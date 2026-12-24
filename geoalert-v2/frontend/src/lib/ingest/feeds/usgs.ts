/** USGS earthquakes, magnitude 2.5+, past day. Severity comes only from the PAGER impact level. */
import type { CapAlert, CapSeverity } from '@/types/cap-normalized';
import { conditionalFetch, parseJson } from '../http';
import { info, latest, toIso } from '../normalize';
import type { FeedAdapter, LoadResult } from './types';

export const USGS_FEED = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson';
const PAGER: Record<string, CapSeverity> = { red: 'Extreme', orange: 'Severe', yellow: 'Moderate', green: 'Minor' };

export interface UsgsFeature {
  id: string;
  properties: {
    mag: number | null; place: string | null; time: number; updated?: number; url: string;
    detail?: string; alert?: string | null; tsunami?: number; sig?: number; status?: string;
  };
  geometry: { coordinates: [number, number, number] };
}

export function fromUsgs(f: UsgsFeature, fetchedAt: string): CapAlert {
  const p = f.properties, mag = p.mag as number;
  const [lon, lat, depth] = f.geometry.coordinates;
  const when = new Date(p.time).toISOString();
  const place = p.place ?? 'Unknown location';
  const facts = [
    `Magnitude ${mag.toFixed(1)}, depth ${Math.round(depth)} km.`,
    p.alert ? `USGS PAGER impact level: ${p.alert}.` : 'USGS has not issued a PAGER impact level.',
    p.sig != null ? `USGS significance ${p.sig}.` : '',
    p.tsunami ? 'USGS flags a tsunami message for this event; check your national warning centre.' : '',
  ].filter(Boolean).join(' ');
  return {
    id: `usgs:${f.id}`, identifier: f.id, feed: 'usgs', authority: 'official',
    sender: 'USGS Earthquake Hazards Program', sent: when, status: 'Actual',
    msgType: p.updated && p.updated - p.time > 3600000 ? 'Update' : 'Alert',
    references: [], incidents: [], category: 'Geo',
    urgency: 'Past', severity: PAGER[p.alert ?? ''] ?? 'Unknown', certainty: 'Observed',
    effective: when, onset: when, expires: null,
    info: info({ event: `M ${mag.toFixed(1)} earthquake`, headline: `M ${mag.toFixed(1)} earthquake, ${place}`, description: facts }),
    otherInfo: [],
    area: { areaDesc: place, geometry: { type: 'Point', coordinates: [lon, lat] }, geocodes: [] },
    sourceUrl: p.url, fetchedAt, stale: false,
  };
}

async function load(): Promise<LoadResult> {
  const res = await conditionalFetch(USGS_FEED);
  const data = parseJson<{ features?: UsgsFeature[]; metadata?: { generated?: number } }>(res.body);
  if (!Array.isArray(data.features)) throw new Error('unexpected response shape');
  const fetchedAt = new Date().toISOString();
  const alerts = data.features.filter(f => f.properties?.mag != null && f.geometry?.coordinates).map(f => fromUsgs(f, fetchedAt));
  return {
    alerts, httpStatus: res.status, etag: res.etag, notModified: res.notModified,
    lastPublishedAt: latest([toIso(data.metadata?.generated), ...alerts.map(a => a.sent)]),
  };
}

export const usgs: FeedAdapter = { id: 'usgs', name: 'USGS Earthquakes', url: USGS_FEED, ttlSec: 60, staleAfterSec: 600, load };
