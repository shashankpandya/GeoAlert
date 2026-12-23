import type { Alert, Severity } from '@/types';

const EONET = 'https://eonet.gsfc.nasa.gov/api/v3/events';

/** Category → how prominently we present it. EONET has no severity, so this is a presentation hint only. */
const CATEGORY_SEVERITY: Record<string, Severity> = {
  wildfires: 'severe', severeStorms: 'severe', volcanoes: 'severe', floods: 'severe',
  drought: 'moderate', landslides: 'moderate', tempExtremes: 'moderate',
  dustHaze: 'minor', manmade: 'minor', seaLakeIce: 'minor', snow: 'minor', waterColor: 'minor',
};

export const WORLD_CATEGORIES: { id: string; label: string; query: string }[] = [
  { id: 'wildfires', label: 'Wildfires', query: 'wildfire' },
  { id: 'severeStorms', label: 'Storms', query: 'storm' },
  { id: 'volcanoes', label: 'Volcanoes', query: 'volcano' },
  { id: 'floods', label: 'Floods', query: 'flood' },
  { id: 'seaLakeIce', label: 'Sea & lake ice', query: 'iceberg' },
  { id: 'earthquakes', label: 'Earthquakes', query: 'earthquake' },
  { id: 'drought', label: 'Drought', query: 'drought' },
];

interface EonetGeometry { date: string; type: string; coordinates: unknown }
interface EonetEvent {
  id: string; title: string; description?: string | null; link: string;
  categories: { id: string; title: string }[];
  geometry: EonetGeometry[];
}

/** Open natural events worldwide from NASA EONET, shaped like our Alert so every view can reuse them. */
export async function fetchWorldEvents(limit = 150, timeoutMs = 12000): Promise<Alert[]> {
  const res = await fetch(`${EONET}?status=open&limit=${limit}&format=json`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`EONET ${res.status}`);
  const data: { events: EonetEvent[] } = await res.json();
  const out: Alert[] = [];
  for (const e of data.events) {
    const g = [...e.geometry].reverse().find(x => x.type === 'Point' || x.type === 'Polygon');
    if (!g) continue;
    const cat = e.categories[0];
    const when = g.date;
    out.push({
      id: `eonet-${e.id}`, externalId: e.id, sourceId: 'nasa-eonet',
      severity: CATEGORY_SEVERITY[cat?.id] ?? 'minor',
      event: e.title,
      headline: e.description || `${cat?.title ?? 'Natural event'} — last observed ${new Date(when).toLocaleDateString()}.`,
      description: '', instruction: '',
      source: {
        classification: 'official', displayName: 'NASA EONET', url: e.link,
        verificationDetails: { httpsVerified: true, domainReputation: 'high', listedInOfficialRegistry: true, registryName: 'NASA' },
      },
      geometry: { type: g.type, coordinates: g.coordinates } as GeoJSON.Geometry,
      effective: when, expires: '',
      areas: cat ? [cat.title] : [],
      origin: 'world', category: cat?.id,
      metadata: { isStale: false, ageMinutes: 0, verificationLevel: 'verified', ingestedAt: when },
    });
  }
  return out;
}
