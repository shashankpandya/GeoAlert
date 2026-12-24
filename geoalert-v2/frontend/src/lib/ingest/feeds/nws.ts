/** US National Weather Service active alerts. Most carry zone codes instead of a shape. */
import type { CapAlert } from '@/types/cap-normalized';
import { conditionalFetch, parseJson, pool } from '../http';
import { CERTAINTIES, MSG_TYPES, SEVERITIES, URGENCIES, cleanGeometry, info, latest, oneOf, polygonsToGeometry, thinGeometry, toIso } from '../normalize';
import type { FeedAdapter, LoadContext, LoadResult } from './types';

export const NWS_FEED = 'https://api.weather.gov/alerts/active';
const HEADERS = { Accept: 'application/geo+json' };
const ZONES_PER_REFRESH = 250;
const ZONES_PER_ALERT = 12;

interface NwsProps {
  id: string; '@id'?: string; areaDesc?: string; geocode?: Record<string, string[]>; affectedZones?: string[];
  references?: { identifier?: string }[]; sent: string; effective?: string; onset?: string | null;
  expires?: string | null; ends?: string | null; status: string; messageType?: string; category?: string;
  severity?: string; certainty?: string; urgency?: string; event: string; senderName?: string;
  headline?: string | null; description?: string | null; instruction?: string | null; response?: string; language?: string;
}
interface NwsFeature { geometry: unknown; properties: NwsProps }

const zones = new Map<string, CapAlert['area']['geometry']>();

export function fromNws(f: NwsFeature, fetchedAt: string, zoneShapes = zones): CapAlert {
  const p = f.properties;
  const sent = toIso(p.sent) ?? fetchedAt;
  let geometry = cleanGeometry(f.geometry);
  if (!geometry) {
    const polys = (p.affectedZones ?? []).slice(0, ZONES_PER_ALERT).flatMap(u => {
      const g = zoneShapes.get(u);
      return g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    });
    geometry = polygonsToGeometry(polys);
  }
  return {
    id: `nws:${p.id}`, identifier: p.id, feed: 'nws', authority: 'official',
    sender: p.senderName || 'National Weather Service', sent, status: 'Actual',
    msgType: oneOf(p.messageType, MSG_TYPES, 'Alert'),
    references: (p.references ?? []).map(r => r.identifier ?? '').filter(Boolean),
    incidents: [], category: p.category || 'Met',
    urgency: oneOf(p.urgency, URGENCIES, 'Unknown'),
    severity: oneOf(p.severity, SEVERITIES, 'Unknown'),
    certainty: oneOf(p.certainty, CERTAINTIES, 'Unknown'),
    effective: toIso(p.effective) ?? sent, onset: toIso(p.onset),
    // `ends` is when the hazard ends; `expires` is only when this message is due to be replaced.
    expires: latest([toIso(p.ends), toIso(p.expires)]),
    info: info({
      language: p.language || 'en-US', event: p.event, headline: p.headline || p.event,
      description: p.description ?? '', instruction: p.instruction ?? '',
      response: p.response && p.response !== 'None' ? [p.response] : [],
    }),
    otherInfo: [],
    area: {
      areaDesc: p.areaDesc ?? '', geometry,
      geocodes: Object.entries(p.geocode ?? {}).flatMap(([name, values]) => values.slice(0, 20).map(value => ({ name, value }))),
    },
    sourceUrl: p['@id'] || `${NWS_FEED}/${p.id}`, fetchedAt, stale: false,
  };
}

async function load({ deadline }: LoadContext): Promise<LoadResult> {
  // NWS rejects a "limit" parameter here.
  const res = await conditionalFetch(NWS_FEED, { headers: HEADERS, timeoutMs: 15000 });
  const data = parseJson<{ features?: NwsFeature[]; updated?: string }>(res.body);
  if (!Array.isArray(data.features)) throw new Error('unexpected response shape');
  const features = data.features.filter(f => f.properties?.status === 'Actual' && f.properties.messageType !== 'Cancel');

  const rank = (s?: string) => ({ Extreme: 0, Severe: 1, Moderate: 2, Minor: 3 } as Record<string, number>)[s ?? ''] ?? 4;
  const missing = [...new Set(
    features.filter(f => !f.geometry)
      .sort((a, b) => rank(a.properties.severity) - rank(b.properties.severity))
      .flatMap(f => (f.properties.affectedZones ?? []).slice(0, ZONES_PER_ALERT)),
  )].filter(u => u.startsWith('https://api.weather.gov/zones/') && !zones.has(u));

  const batch = missing.slice(0, ZONES_PER_REFRESH);
  const skipped = await pool(batch, 12, deadline, async url => {
    try {
      const zone = parseJson<{ geometry?: unknown }>((await conditionalFetch(url, { headers: HEADERS, timeoutMs: Math.max(1000, Math.min(6000, deadline - Date.now() + 1000)), maxAgeMs: 86400000 })).body);
      zones.set(url, thinGeometry(cleanGeometry(zone.geometry), 120));
    } catch { /* retried on a later refresh */ }
  });

  const fetchedAt = new Date().toISOString();
  const alerts = features.map(f => fromNws(f, fetchedAt));
  return {
    alerts, httpStatus: res.status, etag: res.etag, notModified: res.notModified,
    lastPublishedAt: latest([toIso(data.updated), ...alerts.map(a => a.sent)]),
    partial: skipped > 0 || missing.length > batch.length,
  };
}

export const nws: FeedAdapter = { id: 'nws', name: 'US National Weather Service', url: NWS_FEED, ttlSec: 90, staleAfterSec: 900, load };
