/** Small, dependency-free geometry helpers. Everything runs on-device — coordinates never leave the browser. */
export type LatLon = { lat: number; lon: number };
type Ring = number[][];

const R = 6371; // km

export function haversineKm(a: LatLon, b: LatLon): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The backend stores alerts it could not locate as a Point at (0,0) — treat that as "no location". */
export function hasRealLocation(g: unknown): boolean {
  const geom = g as { type?: string; coordinates?: unknown } | undefined;
  if (!geom?.type) return false;
  if (geom.type === 'Point') { const c = geom.coordinates as number[]; return !(c?.[0] === 0 && c?.[1] === 0); }
  return true;
}

function polygons(g: unknown): Ring[][] {
  const geom = g as { type?: string; coordinates?: unknown; geometries?: unknown[] } | undefined;
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates as Ring[]];
  if (geom.type === 'MultiPolygon') return geom.coordinates as Ring[][];
  if (geom.type === 'GeometryCollection') return (geom.geometries ?? []).flatMap(polygons);
  return [];
}
function points(g: unknown): number[][] {
  const geom = g as { type?: string; coordinates?: unknown; geometries?: unknown[] } | undefined;
  if (!geom) return [];
  if (geom.type === 'Point') return [geom.coordinates as number[]];
  if (geom.type === 'MultiPoint') return geom.coordinates as number[][];
  if (geom.type === 'GeometryCollection') return (geom.geometries ?? []).flatMap(points);
  return [];
}

function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True when the point lies inside any Polygon/MultiPolygon of the geometry (holes respected). */
export function pointInGeometry(g: unknown, p: LatLon): boolean {
  return polygons(g).some(rings => rings.length > 0 && inRing(p.lon, p.lat, rings[0]) && !rings.slice(1).some(h => inRing(p.lon, p.lat, h)));
}

function segDistKm(p: LatLon, a: number[], b: number[]): number {
  // Local equirectangular projection around p — accurate enough for alert-sized shapes.
  const k = Math.cos((p.lat * Math.PI) / 180);
  const ax = (a[0] - p.lon) * k, ay = a[1] - p.lat, bx = (b[0] - p.lon) * k, by = b[1] - p.lat;
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy) * 111.195;
}

/** 0 if inside; otherwise approximate distance in km to the nearest edge / point. Infinity if no geometry. */
export function distanceToGeometryKm(g: unknown, p: LatLon): number {
  if (!hasRealLocation(g)) return Infinity;
  if (pointInGeometry(g, p)) return 0;
  let best = Infinity;
  for (const pt of points(g)) best = Math.min(best, haversineKm(p, { lat: pt[1], lon: pt[0] }));
  for (const rings of polygons(g)) for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) best = Math.min(best, segDistKm(p, ring[i], ring[i + 1]));
  }
  return best;
}

export interface Nearby<T> { item: T; inside: boolean; km: number }

/** Items that contain the point or lie within radiusKm, closest first (inside ones lead). */
export function nearby<T extends { geometry?: unknown }>(items: T[], p: LatLon, radiusKm = 100): Nearby<T>[] {
  return items
    .map(item => { const km = distanceToGeometryKm(item.geometry, p); return { item, inside: km === 0, km }; })
    .filter(x => x.km <= radiusKm)
    .sort((a, b) => Number(b.inside) - Number(a.inside) || a.km - b.km);
}

export function bboxOf(g: unknown): [number, number, number, number] | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]); minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
    } else c.forEach(walk);
  };
  walk((g as { coordinates?: unknown })?.coordinates);
  return isFinite(minX) ? [minX, minY, maxX, maxY] : null;
}

function vertexCount(c: unknown): number { return Array.isArray(c) ? (typeof c[0] === 'number' ? 1 : c.reduce((n: number, x) => n + vertexCount(x), 0)) : 0; }
const round2 = (c: unknown): unknown => Array.isArray(c) ? (typeof c[0] === 'number' ? c.map(n => Math.round((n as number) * 100) / 100) : c.map(round2)) : c;

/**
 * Shrinks a geometry for shipping to the browser: coordinates rounded to ~1 km, and very detailed
 * shapes replaced by their bounding box. `approx` tells the UI the match is "in the general area".
 */
export function compactGeometry(g: unknown, maxVertices = 80): { geometry: unknown; approx: boolean } | null {
  const geom = g as { type?: string; coordinates?: unknown } | undefined;
  if (!geom?.type || !hasRealLocation(geom)) return null;
  if (geom.type === 'Point') return { geometry: { type: 'Point', coordinates: round2(geom.coordinates) }, approx: false };
  if (vertexCount(geom.coordinates) <= maxVertices) return { geometry: { type: geom.type, coordinates: round2(geom.coordinates) }, approx: false };
  const b = bboxOf(geom);
  if (!b) return null;
  const [x0, y0, x1, y1] = b.map(n => Math.round(n * 100) / 100);
  return { geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] }, approx: true };
}

const US_STATES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY',
  louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA',
  washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', 'puerto rico': 'PR', guam: 'GU',
};

/**
 * Builds a place matcher. Alerts list areas as "Dallas, TX", so "Texas" also has to match ", TX".
 * Returns a function testing a lowercase haystack.
 */
export function placeMatcher(query: string): (haystack: string) => boolean {
  const q = query.trim().toLowerCase();
  if (!q) return () => true;
  const abbr = US_STATES[q];
  return (h: string) => h.includes(q) || (!!abbr && new RegExp(`(^|[\\s,(])${abbr.toLowerCase()}($|[\\s,;)])`).test(h));
}
