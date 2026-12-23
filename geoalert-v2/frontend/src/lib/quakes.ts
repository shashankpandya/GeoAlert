import type { Alert, Severity } from '@/types';

const FEED = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson';

/** Magnitude → how prominently to present it. The magnitude itself is always shown; this is only a display hint. */
function sevFor(mag: number): Severity {
  return mag >= 7 ? 'extreme' : mag >= 6 ? 'severe' : mag >= 4.5 ? 'moderate' : 'minor';
}

interface UsgsFeature {
  id: string;
  properties: { mag: number | null; place: string | null; time: number; url: string; tsunami?: number; felt?: number | null; sig?: number };
  geometry: { type: 'Point'; coordinates: [number, number, number] };
}

/** Earthquakes of magnitude 2.5+ from the past 7 days, from the USGS Earthquake Hazards Program. */
export async function fetchQuakes(timeoutMs = 15000): Promise<Alert[]> {
  const res = await fetch(FEED, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`USGS ${res.status}`);
  const data: { features: UsgsFeature[] } = await res.json();
  return data.features.filter(f => f.properties.mag != null).map(f => {
    const p = f.properties, mag = p.mag as number, when = new Date(p.time).toISOString();
    const [lon, lat, depth] = f.geometry.coordinates;
    return {
      id: `usgs-${f.id}`, externalId: f.id, sourceId: 'usgs',
      severity: sevFor(mag),
      event: `M ${mag.toFixed(1)} earthquake`,
      headline: `${p.place ?? 'Unknown location'}. Magnitude ${mag.toFixed(1)}, depth ${Math.round(depth)} km.${p.tsunami ? ' A tsunami message was issued; check your national warning centre.' : ''}`,
      description: '', instruction: '',
      source: { classification: 'official', displayName: 'USGS Earthquake Hazards Program', url: p.url, verificationDetails: { httpsVerified: true, domainReputation: 'high', listedInOfficialRegistry: true, registryName: 'USGS' } },
      geometry: { type: 'Point', coordinates: [lon, lat] } as GeoJSON.Geometry,
      effective: when, expires: '',
      areas: p.place ? [p.place] : [],
      origin: 'world', category: 'earthquakes',
      metadata: { isStale: false, ageMinutes: 0, verificationLevel: 'verified', ingestedAt: when },
    } as Alert;
  });
}

/** [west, south, east, north] — India and its immediate surroundings. */
export const INDIA_BBOX: [number, number, number, number] = [66, 5, 99, 38];

export function inIndiaRegion(g: unknown): boolean {
  const c = (g as { coordinates?: unknown })?.coordinates;
  let sx = 0, sy = 0, n = 0;
  const walk = (x: unknown) => { if (!Array.isArray(x)) return; if (typeof x[0] === 'number') { sx += x[0]; sy += x[1] as number; n++; } else x.forEach(walk); };
  walk(c);
  if (!n) return false;
  const lon = sx / n, lat = sy / n, [w, s, e, nn] = INDIA_BBOX;
  return lon >= w && lon <= e && lat >= s && lat <= nn;
}
