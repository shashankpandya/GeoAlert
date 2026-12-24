import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { capCommunity, isProtected } from '@/config/safety-invariants';
import type { CapAlert } from '@/types/cap-normalized';
import { CapParseError, parseCap, parsePolygonText } from '@/lib/ingest/cap-xml';
import { clearSachetCache, identifiersIn, sachet } from '@/lib/ingest/feeds/sachet';
import { fromUsgs } from '@/lib/ingest/feeds/usgs';
import { clearHttpCache, conditionalFetch } from '@/lib/ingest/http';
import { dedupeImd, fitToBudget } from '@/lib/ingest';
import { closeRing, thinGeometry } from '@/lib/ingest/normalize';
import { backoffMs, FeedRunner } from '@/lib/ingest/runner';

const fixture = readFileSync(path.join(__dirname, '../../fixtures/feeds/sachet-alert.xml'), 'utf8');

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); clearHttpCache(); clearSachetCache(); });

const usgsAlert = (over: Partial<CapAlert> = {}): CapAlert => ({
  ...fromUsgs({ id: 'x', properties: { mag: 4, place: 'Test', time: Date.now(), url: 'https://example.test' }, geometry: { coordinates: [77, 28, 10] } }, new Date().toISOString()),
  ...over,
});

describe('CAP XML', () => {
  it('reads namespaced, multilingual CAP and prefers English', () => {
    const c = parseCap(fixture);
    expect(c.info.event).toBe('Heavy Rain');
    expect(c.otherInfo.map(i => i.language)).toEqual(['HI']);
    expect(c.area.geocodes).toEqual([{ name: 'LGD District Code', value: '999' }]);
    expect(c.polygonUrl).toBeNull();
  });

  it.each([
    ['truncated', fixture.slice(0, 200)],
    ['mismatched tags', '<alert><identifier>1</sender></alert>'],
    ['HTML error page', '<html><body>Service unavailable</body></html>'],
    ['empty', ''],
    ['missing fields', '<alert><identifier>1</identifier></alert>'],
    ['entity declaration', '<!DOCTYPE a [<!ENTITY x "y">]><alert/>'],
  ])('rejects malformed input: %s', (_name, xml) => {
    expect(() => parseCap(xml)).toThrow(CapParseError);
  });

  it('turns "lat,lon" pairs into closed [lon, lat] rings', () => {
    const ring = parsePolygonText('28.1,77.1 28.2,77.2 28.1,77.3')!;
    expect(ring[0]).toEqual([77.1, 28.1]);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
    expect(parsePolygonText('28.1,77.1 rubbish')).toBeNull();
  });

  it('keeps thinned rings closed', () => {
    const circle = closeRing(Array.from({ length: 500 }, (_, i) => [77 + Math.cos(i / 80), 28 + Math.sin(i / 80)]))!;
    const g = thinGeometry({ type: 'Polygon', coordinates: [circle] }, 40) as GeoJSON.Polygon;
    expect(g.coordinates[0].length).toBeLessThanOrEqual(45);
    expect(g.coordinates[0].at(-1)).toEqual(g.coordinates[0][0]);
  });
});

describe('SACHET', () => {
  const page = '<a href="https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=111">x</a>';

  it('finds alert links in the feed page', () => {
    expect(identifiersIn(page + page)).toEqual(['111']);
  });

  it('keeps an alert that has no polygon URL and no polygon file', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.endsWith('rss_india.xml') ? new Response(page)
        : url.includes('FetchXMLFile') ? new Response(fixture)
        : new Response('missing', { status: 404 })));
    const { alerts } = await sachet.load({ deadline: Date.now() + 5000 });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].area.geometry).toBeNull();
    expect(alerts[0].sender).toContain('NDMA SACHET');
  });

  it('drops test messages and cancellations', async () => {
    for (const xml of [fixture.replace('>Actual<', '>Test<'), fixture.replace('>Alert<', '>Cancel<')]) {
      clearHttpCache(); clearSachetCache();
      vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('rss_india.xml') ? new Response(page) : new Response(xml))));
      expect((await sachet.load({ deadline: Date.now() + 5000 })).alerts).toHaveLength(0);
    }
  });
});

describe('conditional requests', () => {
  it('sends If-None-Match and reuses the body on 304', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('body-1', { headers: { ETag: '"v1"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    vi.stubGlobal('fetch', fetch);
    await conditionalFetch('https://example.test/a');
    const again = await conditionalFetch('https://example.test/a');
    expect(fetch.mock.calls[1][1].headers['If-None-Match']).toBe('"v1"');
    expect(again).toMatchObject({ status: 304, body: 'body-1', notModified: true, etag: '"v1"' });
  });
});

describe('feed runner', () => {
  it('serves stale data while the source fails, then opens the circuit', async () => {
    vi.useFakeTimers();
    let fail = false;
    const load = vi.fn(async () => {
      if (fail) throw new Error('boom');
      return { alerts: [usgsAlert()], httpStatus: 200, etag: null, notModified: false, lastPublishedAt: null };
    });
    const runner = new FeedRunner({ id: 'usgs', name: 'n', url: 'u', ttlSec: 60, staleAfterSec: 600, load });
    expect((await runner.get()).health.state).toBe('ok');
    fail = true;
    for (let i = 0; i < 3; i++) { vi.advanceTimersByTime(20 * 60000); await runner.get(); }
    const r = await runner.get();
    expect(r.alerts[0].stale).toBe(true);
    expect(r.health).toMatchObject({ state: 'stale', circuit: 'open', error: 'boom' });
    const calls = load.mock.calls.length;
    await runner.get();
    expect(load.mock.calls.length).toBe(calls);
    expect(backoffMs(3)).toBeGreaterThan(backoffMs(2));
  });

  it('keeps expired alerts for a day without counting them as active', async () => {
    vi.useFakeTimers();
    const soon = usgsAlert({ expires: new Date(Date.now() + 30000).toISOString() });
    let alerts = [soon];
    const runner = new FeedRunner({ id: 'nws', name: 'n', url: 'u', ttlSec: 60, staleAfterSec: 600,
      load: async () => ({ alerts, httpStatus: 200, etag: null, notModified: false, lastPublishedAt: null }) });
    await runner.get();
    alerts = [];
    vi.advanceTimersByTime(61000);
    await runner.get();
    const r = await runner.get();
    expect(r.alerts).toHaveLength(1);
    expect(r.health.alertCount).toBe(0);
    vi.advanceTimersByTime(25 * 3600000);
    expect((await runner.get()).alerts).toHaveLength(0);
  });
});

describe('merging', () => {
  it('maps USGS severity from PAGER only', () => {
    expect(usgsAlert().severity).toBe('Unknown');
  });

  it('removes IMD messages already relayed by SACHET', () => {
    const a = usgsAlert({ id: 'sachet:1', identifier: '1', feed: 'sachet' });
    const b = usgsAlert({ id: 'imd:1', identifier: '1', feed: 'imd' });
    expect(dedupeImd([a, b]).map(x => x.id)).toEqual(['sachet:1']);
  });

  it('never lets a community report become protected', () => {
    const c = capCommunity(usgsAlert({ authority: 'community', severity: 'Extreme', urgency: 'Immediate' }));
    expect(c.severity).toBe('Moderate');
    expect(isProtected(c)).toBe(false);
  });

  it('never omits an active protected warning, and lists expired ones last', () => {
    const big = (i: number, over: Partial<CapAlert> = {}) => usgsAlert({ id: `u:${i}`, ...over });
    const alerts = [
      ...Array.from({ length: 30 }, (_, i) => big(i)),
      big(100, { severity: 'Extreme' }),
      big(101, { severity: 'Extreme', expires: new Date(Date.now() - 1000).toISOString() }),
    ];
    const fit = fitToBudget(alerts, 3000);
    expect(fit.omitted).toBeGreaterThan(0);
    expect(fit.alerts[0].id).toBe('u:100');
    const all = fitToBudget(alerts);
    expect(all.alerts.at(-1)!.id).toBe('u:101');
  });
});
