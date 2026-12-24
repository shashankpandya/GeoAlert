/** NDMA SACHET (India). The feed page links to one CAP XML per alert; shapes come from a separate file. */
import type { CapAlert } from '@/types/cap-normalized';
import { conditionalFetch, parseJson, pool } from '../http';
import { parseCap, parsePolygonText, parseXml, type ParsedCap } from '../cap-xml';
import { isRetained, latest, polygonsToGeometry, thinGeometry, toIso } from '../normalize';
import type { FeedAdapter, LoadContext, LoadResult } from './types';

const BASE = 'https://sachet.ndma.gov.in/cap_public_website';
export const SACHET_RSS = `${BASE}/rss/rss_india.xml`;
const LIST = `${BASE}/FetchAllAlertDetails`;
const XML = (id: string) => `${BASE}/FetchXMLFile?identifier=${id}`;
const POLYGON = (id: string) => `${BASE}/FetchPolygonXMLFile?identifier=${id}`;

/** SACHET's firewall refuses some User-Agent strings (a site URL among them), so this one is fixed. */
const UA = { 'User-Agent': 'geoalert/2.0' };
/** Alert files rarely change; ask again (with If-None-Match) after this long. */
const XML_MAX_AGE = 10 * 60 * 1000;

export function identifiersIn(body: string): string[] {
  return [...new Set([...body.matchAll(/FetchXMLFile\?identifier=(\d+)/g)].map(m => m[1]))];
}

export function parsePolygonFile(xml: string): CapAlert['area']['geometry'] {
  const root = parseXml(xml).alert as Record<string, unknown> | undefined;
  const raw = root?.polygon;
  const polys = (Array.isArray(raw) ? raw : raw ? [raw] : [])
    .map(p => parsePolygonText(String(p)))
    .filter(r => r !== null)
    .map(r => [r]);
  return thinGeometry(polygonsToGeometry(polys), 1200);
}

const shapes = new Map<string, CapAlert['area']['geometry']>();
const parsed = new Map<string, ParsedCap>();

export function clearSachetCache(): void { shapes.clear(); parsed.clear(); }

async function load({ deadline }: LoadContext): Promise<LoadResult> {
  const [rss, listRes] = await Promise.all([
    conditionalFetch(SACHET_RSS, { headers: { ...UA, Accept: 'application/rss+xml, text/html' }, timeoutMs: 8000 }),
    // The JSON list supplements the feed (which stops at 100 entries) and carries centroids.
    conditionalFetch(LIST, { headers: UA, timeoutMs: 5000 }).catch(() => null),
  ]);
  let ids = identifiersIn(rss.body);
  const within = () => Math.max(1500, Math.min(8000, deadline - Date.now() + 1000));

  const centroids = new Map<string, [number, number]>();
  try {
    for (const item of parseJson<{ identifier: number | string; centroid?: string }[]>(listRes?.body ?? '[]')) {
      const id = String(item.identifier);
      const [lon, lat] = String(item.centroid ?? '').split(',').map(Number);
      if (Number.isFinite(lon) && Number.isFinite(lat)) centroids.set(id, [lon, lat]);
      if (!ids.includes(id)) ids.push(id);
    }
  } catch { /* the feed alone is enough */ }

  ids = ids.slice(0, 300);
  if (!ids.length && !/CAP|<rss/i.test(rss.body)) throw new Error('feed page had an unexpected shape');

  const caps = new Map<string, ParsedCap>();
  let failed = 0;
  const skippedXml = await pool(ids, 16, deadline, async id => {
    try {
      const res = await conditionalFetch(XML(id), { headers: UA, maxAgeMs: XML_MAX_AGE, timeoutMs: within() });
      const cap = parseCap(res.body);
      parsed.set(id, cap);
      caps.set(id, cap);
    } catch { failed++; }
  });
  for (const id of ids) if (!caps.has(id) && parsed.has(id)) caps.set(id, parsed.get(id)!);
  if (ids.length && !caps.size) throw new Error('no alert file could be read');

  // Cancellations and newer updates replace what they reference.
  const superseded = new Set([...caps.values()].flatMap(c => (c.msgType === 'Cancel' || c.msgType === 'Update' ? c.references : [])));
  const live = [...caps].filter(([, c]) =>
    c.status === 'Actual' && c.msgType !== 'Cancel' && !superseded.has(c.identifier)
    && isRetained(c.expires));

  // Most serious first, so a short time budget still maps the alerts that matter.
  const rank = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3, Unknown: 4 };
  const wanted = live.filter(([id]) => !shapes.has(id)).sort((a, b) => rank[a[1].severity] - rank[b[1].severity]);
  const skippedShapes = await pool(wanted, 12, deadline, async ([id, cap]) => {
    if (cap.area.geometry) return;
    const url = cap.polygonUrl?.startsWith(BASE + '/') ? cap.polygonUrl : POLYGON(id);
    try {
      shapes.set(id, parsePolygonFile((await conditionalFetch(url, { headers: UA, timeoutMs: within() })).body));
    } catch { /* a missing shape never drops the alert */ }
  });

  const fetchedAt = new Date().toISOString();
  const alerts: CapAlert[] = live.map(([id, c]) => {
    const { polygonUrl: _p, status: _s, area, ...rest } = c;
    const point = centroids.get(id);
    return {
      ...rest,
      id: `sachet:${c.identifier}`,
      feed: 'sachet',
      authority: 'official',
      status: 'Actual',
      sender: `${c.sender} via NDMA SACHET`,
      area: { ...area, geometry: area.geometry ?? shapes.get(id) ?? (point ? { type: 'Point', coordinates: point } : null) },
      sourceUrl: XML(id),
      fetchedAt,
      stale: false,
    };
  });
  for (const id of [...shapes.keys()]) if (!ids.includes(id)) shapes.delete(id);
  for (const id of [...parsed.keys()]) if (!ids.includes(id)) parsed.delete(id);

  return {
    alerts,
    httpStatus: rss.status,
    etag: rss.etag,
    notModified: rss.notModified,
    lastPublishedAt: latest([...rss.body.matchAll(/>\s*([A-Z][a-z]{2}, \d{1,2} [A-Z][a-z]{2} \d{4} [\d:]+ GMT)\s*</g)].map(m => toIso(m[1])).concat([...caps.values()].map(c => c.sent))),
    partial: skippedXml > 0 || skippedShapes > 0 || failed > 0,
  };
}

export const sachet: FeedAdapter = {
  id: 'sachet', name: 'NDMA SACHET (India)', url: SACHET_RSS, ttlSec: 120, staleAfterSec: 900, load,
};
