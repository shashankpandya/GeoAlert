import { describe, expect, it } from 'vitest';
import { capCommunity, isProtected, safetyOrder } from '@/config/safety-invariants';
import { absoluteTime, alertTiming } from '@/lib/time-format';
import { renderCrisis } from '@/app/crisis/render';
import type { CapAlert } from '@/types/cap-normalized';

const NOW = Date.parse('2026-12-24T03:34:00Z');

function alert(over: Partial<CapAlert> = {}): CapAlert {
  return {
    id: 'sachet:1', identifier: '1', feed: 'sachet', authority: 'official', sender: 'Test SDMA', sent: '2026-12-24T03:22:00Z', status: 'Actual',
    msgType: 'Alert', references: [], incidents: [], category: 'Met', urgency: 'Expected', severity: 'Moderate', certainty: 'Likely',
    effective: '2026-12-24T03:22:00Z', onset: null, expires: '2026-12-24T03:46:00Z',
    info: { language: 'en', event: 'Flood', headline: 'Flood', description: '', instruction: '', response: [] }, otherInfo: [],
    area: { areaDesc: 'Somewhere', geometry: null, geocodes: [] }, sourceUrl: 'https://example.org/a', fetchedAt: '2026-12-24T03:30:00Z', stale: false, ...over,
  };
}

describe('timezone formatting', () => {
  it('shows local and UTC for IST, UTC and US Central viewers', () => {
    expect(alertTiming('2026-12-24T03:22:00Z', '2026-12-24T03:46:00Z', 'Asia/Kolkata', NOW)).toBe('12m ago · Expires 09:16 IST / 03:46 UTC');
    expect(absoluteTime('2026-12-24T03:46:00Z', 'UTC', NOW)).toBe('03:46 UTC');
    expect(absoluteTime('2026-12-24T03:46:00Z', 'America/Chicago', NOW)).toMatch(/21:46 CST \/ 24 Dec, 03:46 UTC/);
  });
});

describe('community escalation', () => {
  it('cannot become protected or outrank an official warning', () => {
    const faked = capCommunity(alert({
      id: 'x:c', authority: 'community', severity: 'Extreme', urgency: 'Immediate', certainty: 'Observed',
      info: { language: 'en', event: 'Fake', headline: '', description: '', instruction: 'Evacuate now', response: ['Evacuate'] },
    }));
    expect(faked.severity).toBe('Moderate');
    expect(isProtected(faked)).toBe(false);
    const real = alert({ severity: 'Extreme' });
    expect(safetyOrder([faked, real], a => (a.authority === 'community' ? 1e18 : 0))[0]).toBe(real);
  });
});

describe('crisis page against hostile input', () => {
  const data = (alerts: CapAlert[]) => ({ alerts, omitted: 0, generatedAt: new Date(NOW).toISOString(), feeds: [] });
  const evil = '"><script>alert(1)</script>';

  it('escapes feed text, including malformed geometry', () => {
    const html = renderCrisis(data([alert({
      severity: 'Extreme', sender: evil, sourceUrl: 'javascript:alert(1)',
      info: { language: evil, event: evil, headline: evil, description: evil, instruction: evil, response: [] },
      otherInfo: [{ language: evil, event: evil, headline: evil, description: '', instruction: evil, response: [] }],
      area: { areaDesc: evil, geocodes: [], geometry: { type: 'Point', coordinates: [evil, evil] as unknown as number[] } },
    })]), { now: NOW });
    expect(html).not.toContain('<script>alert(1)');
    expect(html).not.toContain('href="javascript:');
  });

  it('prints a long official evacuation instruction in full', () => {
    const instruction = `Evacuate the riverside now. ${'Move to higher ground. '.repeat(100)}END`;
    const many = Array.from({ length: 300 }, (_, i) => alert({ id: `sachet:${i}`, severity: 'Extreme' }));
    many.push(alert({ id: 'sachet:evac', severity: 'Extreme', info: { language: 'en', event: 'Flood', headline: '', description: '', instruction, response: ['Evacuate'] } }));
    let found = false;
    for (let page = 1; page <= 20 && !found; page++) found = renderCrisis(data(many), { now: NOW, page }).includes('END</div>');
    expect(found).toBe(true);
  });

  it('never claims all clear when every source failed or is still loading', () => {
    const feed = { feed: 'sachet', name: 'SACHET', state: 'stale' } as never;
    const html = renderCrisis({ ...data([]), feeds: [feed] }, { now: NOW });
    expect(html).not.toContain('no active alerts right now');
    expect(html).toContain('incomplete');
  });
});
