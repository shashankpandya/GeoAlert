import { describe, expect, it } from 'vitest';
import type { CapAlert, CapAlertsResponse } from '@/types/cap-normalized';
import { MAX_BYTES, renderCrisis } from '@/app/crisis/render';
import { SCRIPT } from '@/app/crisis/assets';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const ring = Array.from({ length: 200 }, (_, i) => [77 + Math.cos(i / 32), 28 + Math.sin(i / 32)]);

// Test-only synthetic input. Never imported by application code.
function make(i: number, over: Partial<CapAlert> = {}, instruction = 'Move to higher ground now. '.repeat(20)): CapAlert {
  return {
    id: `nws:t${i}`, identifier: `t${i}`, feed: 'nws', authority: 'official', sender: 'Test sender',
    sent: '2026-12-24T11:00:00Z', status: 'Actual', msgType: 'Alert', references: [], incidents: [], category: 'Met',
    urgency: 'Expected', severity: 'Moderate', certainty: 'Likely', effective: '2026-12-24T11:00:00Z', onset: null,
    expires: '2026-12-25T11:00:00Z', otherInfo: [],
    info: { language: 'en', event: `Flood Warning ${i}`, headline: 'Heavy rain '.repeat(15), description: '', instruction, response: [] },
    area: { areaDesc: 'District, '.repeat(40), geometry: { type: 'Polygon', coordinates: [ring] }, geocodes: [] },
    sourceUrl: 'https://example.org/a', fetchedAt: '2026-12-24T11:59:00Z', stale: false, ...over,
  };
}
const data = (alerts: CapAlert[]): CapAlertsResponse => ({ alerts, generatedAt: new Date(NOW).toISOString(), feeds: [], omitted: 0 });
const size = (s: string) => new TextEncoder().encode(s).length;

describe('crisis document', () => {
  it('stays under 100 KB on every page with a very large input, without dropping protected warnings', () => {
    const alerts = [
      ...Array.from({ length: 600 }, (_, i) => make(i, { severity: 'Extreme' })),
      ...Array.from({ length: 600 }, (_, i) => make(1000 + i)),
      ...Array.from({ length: 100 }, (_, i) => make(2000 + i, { authority: 'community' })),
    ];
    const seen = new Set<string>();
    let pages = 1;
    for (let p = 1; p <= pages; p++) {
      const html = renderCrisis(data(alerts), { now: NOW, page: p });
      expect(size(html)).toBeLessThan(MAX_BYTES);
      pages = Number(/page \d+ of (\d+)/.exec(html)?.[1] ?? 1);
      for (const m of html.matchAll(/<h3>Flood Warning (\d+)<\/h3>/g)) if (Number(m[1]) < 600) seen.add(m[1]);
    }
    expect(seen.size).toBe(600);
  }, 60_000);

  it('stays under 100 KB with one enormous instruction and never shortens it', () => {
    const huge = 'x'.repeat(200_000);
    const html = renderCrisis(data([make(1, { severity: 'Extreme' }, huge)]), { now: NOW });
    expect(size(html)).toBeLessThan(MAX_BYTES);
    expect(html).not.toContain('xxxx');
    expect(html).toContain('read them at the source');
  });

  it('escapes feed text and rejects script URLs', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const a = make(1, { sourceUrl: 'javascript:alert(1)', sender: evil }, evil);
    a.info.event = a.info.headline = a.area.areaDesc = evil;
    const html = renderCrisis(data([a]), { now: NOW });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
  });

  it('separates community reports and puts protected warnings first', () => {
    const html = renderCrisis(data([make(1, { authority: 'community' }), make(2), make(3, { severity: 'Extreme' })]), { now: NOW });
    expect(html.indexOf('Flood Warning 3')).toBeLessThan(html.indexOf('Flood Warning 2'));
    expect(html.indexOf('Flood Warning 2')).toBeLessThan(html.indexOf('Community reports, unverified'));
  });

  it('never says there are no alerts when sources failed', () => {
    expect(renderCrisis(null, { now: NOW })).toContain('Live alerts are unavailable');
    expect(renderCrisis(null, { now: NOW })).not.toContain('no active alerts');
  });

  it('has hotlines and a valid inline script that keeps location out of requests', () => {
    const html = renderCrisis(data([]), { now: NOW });
    for (const n of ['112', '108', '1078', '911']) expect(html).toContain(`tel:${n}`);
    expect(() => new Function(SCRIPT)).not.toThrow();
    expect(SCRIPT.match(/fetch\([^)]*\)/g)).toEqual(["fetch('/api/alerts'+(B.getAttribute('data-region')"]);
    expect(SCRIPT).not.toMatch(/document\.cookie|sendBeacon|XMLHttpRequest/);
  });
});

describe('expired alerts', () => {
  it('are not listed', () => {
    const html = renderCrisis(data([make(7, { severity: 'Extreme', expires: '2026-12-24T11:30:00Z' })]), { now: NOW });
    expect(html).not.toContain('Flood Warning 7');
  });
});
