/** Pure logic behind the live map: layers, time steps, regions and the shareable URL. */
import { SEVERITY_RANK, URGENCY_RANK, coarsen, isExpired, isProtected, safetyOrder } from '@/config/safety-invariants';
import { bboxOf, hasRealLocation } from '@/lib/geo';
import type { CapAlert, FeedId } from '@/types/cap-normalized';

export const LAYERS = [
  { id: 'warnings', label: 'Official Warnings' },
  { id: 'quakes', label: 'Earthquakes' },
  { id: 'nasa', label: 'NASA Open Events' },
  { id: 'gdacs', label: 'GDACS' },
] as const;
export type LayerId = (typeof LAYERS)[number]['id'];
export const ALL_LAYERS: LayerId[] = LAYERS.map(l => l.id);

const FEED_LAYER: Record<FeedId, LayerId> = { sachet: 'warnings', imd: 'warnings', nws: 'warnings', usgs: 'quakes', eonet: 'nasa', gdacs: 'gdacs' };
export const layerOf = (a: CapAlert): LayerId => FEED_LAYER[a.feed];

export type Region = 'india' | 'world' | 'us';
/** [west, south, east, north] */
export const REGION_BBOX: Record<'india' | 'us', [number, number, number, number]> = {
  india: [66, 5, 99, 38],
  us: [-126, 24, -66, 50],
};

export function inRegion(a: CapAlert, region: Region): boolean {
  if (region === 'world') return true;
  if (region === 'india' && (a.feed === 'sachet' || a.feed === 'imd')) return true;
  if (region === 'us' && a.feed === 'nws') return true;
  const b = bboxOf(a.area.geometry);
  if (!b || !hasRealLocation(a.area.geometry)) return false;
  const [w, s, e, n] = REGION_BBOX[region];
  const lon = (b[0] + b[2]) / 2, lat = (b[1] + b[3]) / 2;
  return lon >= w && lon <= e && lat >= s && lat <= n;
}

/** Hours from now. Negative shows the past, positive shows what expires within that many hours. */
export const TIME_STEPS = [-24, -18, -12, -6, -3, -1, 0, 1, 3, 6, 12, 24] as const;
export const LIVE_STEP = TIME_STEPS.indexOf(0);

export function stepLabel(hours: number): string {
  if (hours === 0) return 'Live';
  return hours < 0 ? `${-hours}h ago` : `Expiring in next ${hours}h`;
}

export function atTime(alerts: CapAlert[], hours: number, now = Date.now()): CapAlert[] {
  if (hours === 0) return alerts.filter(a => !isExpired(a, now));
  const t = now + hours * 3_600_000;
  if (hours > 0) return alerts.filter(a => a.expires !== null && Date.parse(a.expires) > now && Date.parse(a.expires) <= t);
  return alerts.filter(a => Date.parse(a.effective || a.sent) <= t && !isExpired(a, t));
}

/** Deterministic order: protected warnings first, then severity, urgency and recency. */
export function mapOrder(alerts: CapAlert[]): CapAlert[] {
  return safetyOrder(alerts, a => SEVERITY_RANK[a.severity] * 1e13 + URGENCY_RANK[a.urgency] * 1e12 + Date.parse(a.sent) / 1e3);
}

/** Protected warnings in force now that the person's own choices have taken off screen. */
export function hiddenProtected(live: CapAlert[], shown: CapAlert[]): number {
  const ids = new Set(shown.map(a => a.id));
  return live.filter(a => isProtected(a) && !ids.has(a.id)).length;
}

export interface Camera { lat: number; lon: number; z: number }
export interface MapUrlState { camera: Camera | null; layers: LayerId[] | null; region: Region | null }

export function parseMapState(search: string): MapUrlState {
  const sp = new URLSearchParams(search);
  const num = (k: string) => { const v = sp.get(k); return v === null || v.trim() === '' ? NaN : Number(v); };
  const lat = num('lat'), lon = num('lon'), z = num('z');
  const camera = Math.abs(lat) <= 90 && Math.abs(lon) <= 180
    ? { lat: coarsen(lat), lon: coarsen(lon), z: z >= 0 && z <= 18 ? z : 4 } : null;
  const raw = sp.get('layers');
  const layers = raw === null ? null : ALL_LAYERS.filter(l => raw.split(',').includes(l));
  const r = sp.get('region');
  return { camera, layers, region: r === 'india' || r === 'world' || r === 'us' ? r : null };
}

/**
 * The new query string, keeping unrelated parameters. Pass camera only for a view the person moved
 * by hand: URLs reach our server, so a geolocation-derived centre must be passed as null.
 */
export function writeMapState(search: string, s: { camera: Camera | null; layers: LayerId[]; region: Region }): string {
  const sp = new URLSearchParams(search);
  for (const k of ['lat', 'lon', 'z', 'layers', 'layer', 'region']) sp.delete(k);
  if (s.camera) {
    sp.set('lat', String(coarsen(s.camera.lat)));
    sp.set('lon', String(coarsen(s.camera.lon)));
    sp.set('z', String(Math.round(s.camera.z * 10) / 10));
  }
  if (s.layers.length !== ALL_LAYERS.length) sp.set('layers', s.layers.join(','));
  sp.set('region', s.region);
  return `?${sp.toString().replace(/%2C/g, ',')}`;
}

export function toFeatureCollection(alerts: CapAlert[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: alerts.filter(a => hasRealLocation(a.area.geometry)).map(a => ({
      type: 'Feature',
      geometry: a.area.geometry as GeoJSON.Geometry,
      properties: { alertId: a.id, severity: a.severity, event: a.info.event, authority: a.authority },
    })),
  };
}
