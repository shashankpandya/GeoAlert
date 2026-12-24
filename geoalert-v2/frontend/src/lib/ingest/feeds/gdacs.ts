/** GDACS (UN OCHA and European Commission JRC) disaster alerts, polled over a rolling date window. */
import type { CapAlert, CapSeverity } from '@/types/cap-normalized';
import { conditionalFetch, parseJson } from '../http';
import { cleanGeometry, info, latest, toIso } from '../normalize';
import type { FeedAdapter, LoadResult } from './types';

export const GDACS_FEED = 'https://www.gdacs.org/gdacsapi/api/Events/geteventlist/SEARCH';
const LEVEL: Record<string, CapSeverity> = { Red: 'Extreme', Orange: 'Severe', Green: 'Minor' };
const WINDOW = 3 * 86400000;
const TYPE: Record<string, string> = { EQ: 'Earthquake', TC: 'Tropical cyclone', FL: 'Flood', VO: 'Volcano', DR: 'Drought', WF: 'Wildfire' };

export interface GdacsFeature {
  geometry: unknown;
  properties: {
    eventtype: string; eventid: number; episodeid: number; name?: string; description?: string;
    alertlevel: string; iscurrent?: string | boolean; fromdate: string; todate: string; datemodified?: string;
    country?: string; url?: { report?: string }; severitydata?: { severitytext?: string };
  };
}

/** GDACS times are UTC without a zone marker. */
const utc = (s: string | undefined) => (s ? toIso(/(Z|[+-]\d\d:\d\d)$/.test(s) ? s : `${s}Z`) : null);

export function fromGdacs(f: GdacsFeature, fetchedAt: string): CapAlert {
  const p = f.properties;
  const id = `${p.eventtype}-${p.eventid}`;
  const kind = TYPE[p.eventtype] ?? 'Disaster';
  const from = utc(p.fromdate) ?? fetchedAt;
  return {
    id: `gdacs:${id}`, identifier: id, feed: 'gdacs', authority: 'official',
    sender: 'GDACS (UN OCHA / European Commission JRC)', sent: utc(p.datemodified) ?? from, status: 'Actual',
    msgType: 'Alert', references: [], incidents: [id], category: kind,
    urgency: 'Unknown', severity: LEVEL[p.alertlevel] ?? 'Unknown', certainty: 'Observed',
    effective: from, onset: from, expires: null,
    info: info({
      event: p.name || `${kind} ${p.country ?? ''}`.trim(),
      description: [`GDACS ${p.alertlevel} alert, an automated impact estimate.`, p.severitydata?.severitytext, p.description].filter(Boolean).join(' '),
    }),
    otherInfo: [],
    area: { areaDesc: p.country || 'Offshore or unspecified', geometry: cleanGeometry(f.geometry), geocodes: [] },
    sourceUrl: p.url?.report ?? `https://www.gdacs.org/report.aspx?eventid=${p.eventid}&eventtype=${p.eventtype}`,
    fetchedAt, stale: false,
  };
}

export function isRecent(f: GdacsFeature, now = Date.now()): boolean {
  const end = utc(f.properties.todate);
  return String(f.properties.iscurrent) === 'true' || (!!end && now - Date.parse(end) < WINDOW);
}

async function load(): Promise<LoadResult> {
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  const range = `fromDate=${day(Date.now() - WINDOW)}&toDate=${day(Date.now())}`;
  const get = async (levels: string) => {
    const res = await conditionalFetch(`${GDACS_FEED}?${range}&alertlevel=${levels}`, { timeoutMs: 15000 });
    const data = parseJson<{ features?: GdacsFeature[] }>(res.body || '{"features":[]}');
    return { res, features: data.features ?? [] };
  };
  // Separate requests: the API returns at most 100 events, and Green must not crowd out Red.
  const [major, green] = await Promise.all([get('Orange;Red'), get('Green').catch(() => null)]);

  const events = new Map<string, GdacsFeature>();
  for (const f of [...(green?.features ?? []), ...major.features]) {
    if (f.properties?.eventid && isRecent(f)) events.set(`${f.properties.eventtype}-${f.properties.eventid}`, f);
  }
  const fetchedAt = new Date().toISOString();
  const alerts = [...events.values()].map(f => fromGdacs(f, fetchedAt));
  return {
    alerts, httpStatus: major.res.status, etag: major.res.etag, notModified: major.res.notModified,
    lastPublishedAt: latest(alerts.map(a => a.sent)), partial: !green,
  };
}

export const gdacs: FeedAdapter = { id: 'gdacs', name: 'GDACS', url: GDACS_FEED, ttlSec: 360, staleAfterSec: 3600, load };
