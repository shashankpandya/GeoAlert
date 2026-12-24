/** NASA EONET open events. A science catalogue, not a warning service: severity stays Unknown ("Unrated"). */
import type { CapAlert } from '@/types/cap-normalized';
import { conditionalFetch, parseJson } from '../http';
import { cleanGeometry, info, latest, thinGeometry, toIso } from '../normalize';
import type { FeedAdapter, LoadResult } from './types';

export const EONET_FEED = 'https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&limit=300';

export interface EonetFeature {
  geometry: unknown;
  properties: {
    id: string; title: string; description?: string | null; link: string; date: string;
    magnitudeValue?: number | null; magnitudeUnit?: string | null; categories?: { id: string; title: string }[];
  };
}

export function fromEonet(f: EonetFeature, fetchedAt: string): CapAlert {
  const p = f.properties;
  const when = toIso(p.date) ?? fetchedAt;
  const category = p.categories?.[0]?.title ?? 'Natural event';
  const size = p.magnitudeValue != null ? ` Reported size: ${p.magnitudeValue} ${p.magnitudeUnit ?? ''}.` : '';
  return {
    id: `eonet:${p.id}`, identifier: p.id, feed: 'eonet', authority: 'observational',
    sender: 'NASA EONET', sent: when, status: 'Actual', msgType: 'Alert',
    references: [], incidents: [], category: p.categories?.[0]?.id ?? 'other',
    urgency: 'Unknown', severity: 'Unknown', certainty: 'Observed',
    effective: when, onset: null, expires: null,
    info: info({ event: p.title, description: `${p.description ?? `${category} tracked by NASA.`}${size} This is not an official warning.` }),
    otherInfo: [],
    area: { areaDesc: category, geometry: thinGeometry(cleanGeometry(f.geometry), 200), geocodes: [] },
    sourceUrl: p.link, fetchedAt, stale: false,
  };
}

async function load(): Promise<LoadResult> {
  const res = await conditionalFetch(EONET_FEED, { timeoutMs: 15000 });
  const data = parseJson<{ features?: EonetFeature[] }>(res.body);
  if (!Array.isArray(data.features)) throw new Error('unexpected response shape');
  // One feature per observation; keep the newest for each event.
  const newest = new Map<string, EonetFeature>();
  for (const f of data.features) {
    if (!f.properties?.id) continue;
    const cur = newest.get(f.properties.id);
    if (!cur || Date.parse(f.properties.date) > Date.parse(cur.properties.date)) newest.set(f.properties.id, f);
  }
  const fetchedAt = new Date().toISOString();
  const alerts = [...newest.values()].map(f => fromEonet(f, fetchedAt));
  return { alerts, httpStatus: res.status, etag: res.etag, notModified: res.notModified, lastPublishedAt: latest(alerts.map(a => a.sent)) };
}

export const eonet: FeedAdapter = { id: 'eonet', name: 'NASA EONET', url: EONET_FEED, ttlSec: 600, staleAfterSec: 3600, load };
