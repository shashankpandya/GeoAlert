/** Server only: merges every feed into one CAP-shaped list. */
import { capCommunity, isExpired, isProtected, safetyOrder, SEVERITY_RANK } from '@/config/safety-invariants';
import type { CapAlert, CapAlertsResponse } from '@/types/cap-normalized';
import type { FeedHealth } from '@/types/feed-health';
import { FeedRunner } from './runner';
import { sachet } from './feeds/sachet';
import { imd } from './feeds/imd';
import { usgs } from './feeds/usgs';
import { nws } from './feeds/nws';
import { eonet } from './feeds/eonet';
import { gdacs } from './feeds/gdacs';
import { firstPoint, thinGeometry } from './normalize';

/** Room to spare under the 4.5 MB serverless response limit. */
export const MAX_BYTES = 3_400_000;
const INDIA_BBOX = [66, 5, 99, 38] as const;

const runners = [sachet, imd, usgs, nws, eonet, gdacs].map(a => new FeedRunner(a));

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Drops IMD messages that SACHET already relays. */
export function dedupeImd(alerts: CapAlert[]): CapAlert[] {
  const key = (a: CapAlert) => `${norm(a.info.event)}|${a.expires ? Date.parse(a.expires) : ''}|${norm(a.area.areaDesc)}`;
  const sachetAlerts = alerts.filter(a => a.feed === 'sachet');
  const ids = new Set(sachetAlerts.map(a => a.identifier));
  const keys = new Set(sachetAlerts.map(key));
  return alerts.filter(a => a.feed !== 'imd' || (!ids.has(a.identifier) && !keys.has(key(a))));
}

export function inIndia(a: CapAlert): boolean {
  if (a.feed === 'sachet' || a.feed === 'imd') return true;
  if (a.feed === 'nws') return false;
  const p = firstPoint(a.area.geometry);
  const [w, s, e, n] = INDIA_BBOX;
  return !!p && p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

interface Level { vertices: number; description: number; geocodes: number }
const LEVELS: Level[] = [
  { vertices: 80, description: 500, geocodes: 30 },
  { vertices: 40, description: 240, geocodes: 12 },
  { vertices: 20, description: 120, geocodes: 6 },
];

/** Trims optional detail. Official wording of active protected warnings is never touched. */
function slim(a: CapAlert, level: Level): CapAlert {
  if (isProtected(a) && !isExpired(a)) return { ...a, area: { ...a.area, geometry: thinGeometry(a.area.geometry, level.vertices * 5) } };
  const short = (i: CapAlert['info']) => ({ ...i, description: clip(i.description, level.description) });
  return {
    ...a,
    info: short(a.info),
    otherInfo: a.otherInfo.map(short),
    references: a.references.slice(0, 3),
    area: { ...a.area, areaDesc: clip(a.area.areaDesc, 300), geometry: thinGeometry(a.area.geometry, level.vertices), geocodes: a.area.geocodes.slice(0, level.geocodes) },
  };
}

/**
 * Active alerts first in safety order, recently expired ones after them. Detail is reduced before
 * anything is left out, and active protected warnings are never left out.
 */
export function fitToBudget(alerts: CapAlert[], maxBytes = MAX_BYTES): { alerts: CapAlert[]; omitted: number } {
  const score = (a: CapAlert) => SEVERITY_RANK[a.severity] * 1e12 + Date.parse(a.sent) / 1000;
  const ordered = [
    ...safetyOrder(alerts.filter(a => !isExpired(a)), score),
    ...safetyOrder(alerts.filter(a => isExpired(a)), score),
  ];
  const sizeOf = (a: CapAlert) => Buffer.byteLength(JSON.stringify(a)) + 1;
  let slimmed = ordered;
  for (const level of LEVELS) {
    slimmed = ordered.map(a => slim(a, level));
    if (slimmed.reduce((n, a) => n + sizeOf(a), 0) <= maxBytes) return { alerts: slimmed, omitted: 0 };
  }
  const must = (a: CapAlert) => isProtected(a) && !isExpired(a);
  let room = maxBytes - slimmed.filter(must).reduce((n, a) => n + sizeOf(a), 0);
  const kept = slimmed.filter(a => {
    if (must(a)) return true;
    const size = sizeOf(a);
    if (size > room) return false;
    room -= size;
    return true;
  });
  return { alerts: kept, omitted: ordered.length - kept.length };
}

export async function getFeedHealth(): Promise<FeedHealth[]> {
  return Promise.all(runners.map(async r => (await r.get()).health));
}

export async function getAlerts(opts: { region?: 'india' | 'world' } = {}): Promise<CapAlertsResponse> {
  const results = await Promise.all(runners.map(r => r.get()));
  let alerts = dedupeImd(results.flatMap(r => r.alerts)).map(capCommunity);
  if (opts.region === 'india') alerts = alerts.filter(inIndia);
  return { ...fitToBudget(alerts), generatedAt: new Date().toISOString(), feeds: results.map(r => r.health) };
}
