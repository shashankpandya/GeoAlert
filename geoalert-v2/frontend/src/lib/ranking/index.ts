/**
 * On-device ranking. Browser only; nothing here makes a network request.
 * Learning only re-orders Moderate, Minor and Unrated items that are not protected (see safety-invariants).
 */
import { isLearnable } from '@/config/safety-invariants';
import type { CapAlert } from '@/types/cap-normalized';
import { featureVector, hazardOf } from './features';
import { mute, REWARD, update } from './model';
import { contextFor, DAY_MS, orderWithModel, type Decision } from './order';
import { clearStore, loadLog, loadModel, saveLog, saveModel } from './store';
import { chooseLead, updateTiming, type LeadChoice, type TimingFeedback } from './timing';

export type FeedbackKind = 'open_guidance' | 'dismiss' | 'mute_category';
export interface RankContext { position?: { lat: number; lon: number } | null; now?: number }

/** Exploration is off unless the build sets NEXT_PUBLIC_RL_EXPLORE=true. */
const exploring = () => process.env.NEXT_PUBLIC_RL_EXPLORE === 'true';

/** What the last ranking showed; memory only. */
let lastFeatures = new Map<string, number[]>();
let lastDecision: (Decision & { id: string }) | null = null;

/** Writes run one at a time so quick taps cannot overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();
function serial(task: () => Promise<void>): Promise<void> {
  const next = queue.then(task).catch(() => { /* storage unavailable: keep the baseline */ });
  queue = next;
  return next;
}

/** Always returns every input alert, in safetyOrder. */
export async function rankAlerts(alerts: CapAlert[], ctx: RankContext = {}): Promise<CapAlert[]> {
  await queue;
  const model = await loadModel().catch(() => null);
  const ranked = orderWithModel(alerts, model, ctx.position, { now: ctx.now, explore: exploring() });
  lastFeatures = ranked.features;
  lastDecision = ranked.decision;
  return ranked.alerts;
}

/** No-op for alerts that are not learnable. */
export function recordFeedback(alert: CapAlert, kind: FeedbackKind, ctx: RankContext = {}): Promise<void> {
  if (!isLearnable(alert)) return Promise.resolve();
  const now = ctx.now ?? Date.now();
  const shown = lastFeatures.get(alert.id);
  const decision = lastDecision?.id === alert.id ? lastDecision : null;
  if (decision) lastDecision = null; // one reward per shown choice
  return serial(async () => {
    const m = await loadModel();
    const x = shown ?? featureVector(alert, contextFor(m, now), ctx.position);
    update(m, x, REWARD[kind]);
    m.dismissals = m.dismissals.filter(t => now - t < DAY_MS).slice(-19);
    if (kind !== 'open_guidance') m.dismissals.push(now);
    if (kind === 'mute_category') mute(m, hazardOf(alert));
    await saveModel(m);
    if (decision) {
      const { candidates, chosen, propensity } = decision;
      await saveLog([...(await loadLog()), { candidates, chosen, propensity, reward: REWARD[kind] }]);
    }
  });
}

/** When to notify ahead of onset. Protected warnings are always immediate. */
export async function suggestLeadTime(alert: CapAlert): Promise<LeadChoice> {
  if (!isLearnable(alert)) return { immediate: true };
  await queue;
  return loadModel().then(m => chooseLead(alert, m), () => ({ immediate: true as const }));
}

export function recordTimingFeedback(alert: CapAlert, bin: number, feedback: TimingFeedback): Promise<void> {
  if (!isLearnable(alert)) return Promise.resolve();
  return serial(async () => {
    const m = await loadModel();
    updateTiming(m, bin, feedback);
    await saveModel(m);
  });
}

export async function resetRankingModel(): Promise<void> {
  lastFeatures = new Map();
  lastDecision = null;
  await serial(clearStore);
}
