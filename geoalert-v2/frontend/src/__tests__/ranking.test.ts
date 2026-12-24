import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { isLearnable, isProtected } from '@/config/safety-invariants';
import type { CapAlert } from '@/types/cap-normalized';
import { DIM, featureVector, hazardOf } from '@/lib/ranking/features';
import { rankAlerts, recordFeedback, resetRankingModel, suggestLeadTime } from '@/lib/ranking';
import { freshModel, mute, update } from '@/lib/ranking/model';
import { contextFor, orderWithModel } from '@/lib/ranking/order';
import { doublyRobust, type LoggedEvent } from '@/lib/ranking/ope';
import { loadLog, loadModel } from '@/lib/ranking/store';
import { updateTiming, chooseLead } from '@/lib/ranking/timing';

const NOW = Date.parse('2026-12-24T12:00:00Z');

function alert(id: string, over: Partial<CapAlert> = {}, event = 'Heat advisory', response: string[] = []): CapAlert {
  return {
    id, identifier: id, feed: 'nws', authority: 'official', sender: 'test', sent: '2026-12-24T11:00:00Z',
    status: 'Actual', msgType: 'Alert', references: [], incidents: [], category: 'Met',
    urgency: 'Expected', severity: 'Minor', certainty: 'Likely', effective: '2026-12-24T11:00:00Z',
    onset: null, expires: null,
    info: { language: 'en', event, headline: event, description: '', instruction: '', response },
    otherInfo: [], area: { areaDesc: 'x', geometry: { type: 'Point', coordinates: [77.2, 28.6] }, geocodes: [] },
    sourceUrl: 'https://example.invalid', fetchedAt: '2026-12-24T11:59:00Z', stale: false, ...over,
  };
}

const protectedOnes = [
  alert('p-extreme', { severity: 'Extreme', urgency: 'Future', certainty: 'Possible' }),
  alert('p-immediate', { severity: 'Minor', urgency: 'Immediate' }),
  alert('p-evac', { severity: 'Moderate' }, 'Flood warning', ['Evacuate']),
];
const others = [
  alert('minor', {}, 'Dense fog'),
  alert('community', { authority: 'community', severity: 'Moderate' }, 'Flood report'),
  alert('unrated', { severity: 'Unknown', authority: 'observational' }, 'Wildfire'),
];

/** Small seeded generator so a failing run can be repeated. */
function prng(seed: number) {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
}

describe('safety override invariance', () => {
  it('keeps protected warnings on top across 1,000 adversarial reward simulations', () => {
    for (let sim = 1; sim <= 1000; sim++) {
      const rand = prng(sim);
      const m = freshModel();
      const ctx = contextFor(m, NOW);
      // Attack the model: huge boosts for the unprotected items, huge penalties for hazards of the protected ones.
      for (let step = 0; step < 8; step++) {
        const target = others[Math.floor(rand() * others.length)];
        update(m, featureVector(target, ctx, null), 1e9 * rand());
        update(m, featureVector(protectedOnes[step % 3], ctx, null), -1e9 * rand());
      }
      if (sim % 2) protectedOnes.forEach(p => mute(m, hazardOf(p)));
      // Also poke the weights directly, including values no training could produce.
      if (sim % 3 === 0) m.theta = m.theta.map(() => (rand() - 0.5) * 1e12);
      if (sim % 7 === 0) m.theta = m.theta.map(() => (rand() < 0.5 ? NaN : Infinity));

      const input = [...others, ...protectedOnes].sort(() => rand() - 0.5);
      const out = orderWithModel(input, m, { lat: 28.61, lon: 77.21 }, { now: NOW, explore: true, random: rand }).alerts;
      expect(out).toHaveLength(input.length);
      expect(out.slice(0, 3).every(isProtected)).toBe(true);
      expect(out.slice(3).every(isLearnable)).toBe(true);
    }
  });

  it('never gives learning code a protected or Severe alert', () => {
    const severe = alert('severe', { severity: 'Severe' });
    const ranked = orderWithModel([...others, ...protectedOnes, severe], freshModel(), null, { now: NOW, explore: true });
    expect([...ranked.features.keys()].sort()).toEqual(['community', 'minor', 'unrated']);
    expect(ranked.alerts.indexOf(severe)).toBe(3);
  });
});

describe('public API', () => {
  beforeEach(() => resetRankingModel());

  it('lowers dismissed hazards, keeps every alert, and reset restores the baseline', async () => {
    const list = [alert('fog', {}, 'Dense fog'), alert('heat', {}, 'Heat advisory'), ...protectedOnes];
    const before = (await rankAlerts(list, { now: NOW })).map(a => a.id);
    const topLearnable = before[3];
    await recordFeedback(list.find(a => a.id === topLearnable)!, 'mute_category', { now: NOW });
    const after = (await rankAlerts(list, { now: NOW })).map(a => a.id);
    expect(after).toHaveLength(list.length);
    expect(after[4]).toBe(topLearnable);
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(await loadLog()).toHaveLength(1);

    await resetRankingModel();
    expect((await rankAlerts(list, { now: NOW })).map(a => a.id)).toEqual(before);
    expect(await loadLog()).toHaveLength(0);
  });

  it('ignores feedback on protected warnings', async () => {
    for (const p of protectedOnes) await recordFeedback(p, 'mute_category');
    const m = await loadModel();
    expect(m.n).toBe(0);
    expect(m.muted).toEqual([]);
    expect(await suggestLeadTime(protectedOnes[0])).toEqual({ immediate: true });
  });

  it('does not lose updates from quick taps', async () => {
    await Promise.all([0, 1, 2, 3].map(() => recordFeedback(others[0], 'dismiss', { now: NOW })));
    expect((await loadModel()).n).toBe(4);
  });

  it('fails open when storage is unavailable', async () => {
    const real = globalThis.indexedDB;
    // @ts-expect-error simulate a browser with storage blocked
    delete globalThis.indexedDB;
    try {
      const out = await rankAlerts([...others, ...protectedOnes], { now: NOW });
      expect(out).toHaveLength(6);
      expect(out.slice(0, 3).every(isProtected)).toBe(true);
      await expect(recordFeedback(others[0], 'dismiss')).resolves.toBeUndefined();
    } finally {
      globalThis.indexedDB = real;
    }
  });
});

describe('model, timing and evaluation', () => {
  it('weighs a dismissal more heavily than an open', () => {
    const m = freshModel();
    const x = featureVector(others[0], contextFor(m, NOW), null);
    update(m, x, 1);
    update(m, x, -2);
    expect(m.theta.reduce((s, v, i) => s + v * x[i], 0)).toBeLessThan(0);
    expect(x).toHaveLength(DIM);
  });

  it('ranks 1,000 learnable alerts well inside 5 ms per item', () => {
    const many = Array.from({ length: 1000 }, (_, i) => alert(`a${i}`));
    const start = performance.now();
    orderWithModel(many, freshModel(), { lat: 28.6, lon: 77.2 }, { now: NOW, explore: true });
    expect((performance.now() - start) / many.length).toBeLessThan(5);
  });

  it('moves the lead time toward the bin people accept', () => {
    const m = freshModel();
    updateTiming(m, 2, 'DISMISS');
    updateTiming(m, 4, 'NOW');
    expect(chooseLead(others[0], m)).toEqual({ immediate: false, bin: 4, leadMinutes: 50 });
  });

  it('doubly robust estimate recovers a known policy value from uniform logs', () => {
    const rand = prng(99);
    const candidates = [[1, 0], [0, 1]];
    const truth = [1, -2];
    const log: LoggedEvent[] = Array.from({ length: 4000 }, () => {
      const chosen = rand() < 0.5 ? 0 : 1;
      return { candidates, chosen, propensity: 0.5, reward: truth[chosen] };
    });
    // A deliberately wrong reward model: the propensity correction has to fix it.
    const result = doublyRobust(log, () => 0, () => 0);
    expect(result.value).toBeCloseTo(1, 1);
    expect(result.matched).toBeCloseTo(0.5, 1);
    expect(doublyRobust([], () => 0, () => 0).n).toBe(0);
  });
});
