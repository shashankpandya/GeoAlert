/** Small helpers shared by the feed adapters. */
import type { CapAlert, CapInfo } from '@/types/cap-normalized';

export function toIso(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const t = typeof v === 'number' ? v : Date.parse(v);
  if (!Number.isFinite(t)) return null;
  // Keep the source's own offset when it is already ISO 8601.
  return typeof v === 'string' && /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(v) ? v : new Date(t).toISOString();
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find(a => a.toLowerCase() === String(v ?? '').trim().toLowerCase()) ?? fallback;
}

export const SEVERITIES = ['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown'] as const;
export const URGENCIES = ['Immediate', 'Expected', 'Future', 'Past', 'Unknown'] as const;
export const CERTAINTIES = ['Observed', 'Likely', 'Possible', 'Unlikely', 'Unknown'] as const;
export const MSG_TYPES = ['Alert', 'Update', 'Cancel', 'Ack', 'Error'] as const;

export function info(p: Partial<CapInfo> & { event: string }): CapInfo {
  return { language: 'en', headline: p.event, description: '', instruction: '', response: [], ...p };
}

export function latest(dates: (string | null)[]): string | null {
  let best: string | null = null;
  for (const d of dates) if (d && (!best || Date.parse(d) > Date.parse(best))) best = d;
  return best;
}

/** Expired alerts are kept this long for the "past 24 hours" view. Callers separate them with isExpired(). */
export const KEEP_EXPIRED_MS = 24 * 3600_000;

export function isRetained(expires: string | null, now = Date.now()): boolean {
  return !expires || Date.parse(expires) > now - KEEP_EXPIRED_MS;
}

type Geometry = CapAlert['area']['geometry'];
type Ring = number[][];

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Rounds, drops repeats, closes the ring. Returns null when fewer than three distinct points remain. */
export function closeRing(points: number[][], dp = 3): Ring | null {
  const ring: Ring = [];
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90) continue;
    const p = [round(x, dp), round(y, dp)];
    const last = ring[ring.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) ring.push(p);
  }
  if (ring.length && (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1])) ring.push([...ring[0]]);
  return ring.length >= 4 ? ring : null;
}

export function polygonsToGeometry(polys: Ring[][]): Geometry {
  if (!polys.length) return null;
  return polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
}

/** Accepts any GeoJSON geometry from a feed and returns one of the three contract shapes, or null. */
export function cleanGeometry(g: unknown): Geometry {
  const geom = g as { type?: string; coordinates?: unknown } | null | undefined;
  if (!geom?.coordinates) return null;
  if (geom.type === 'Point') {
    const [x, y] = geom.coordinates as number[];
    if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) return null;
    return { type: 'Point', coordinates: [round(x, 3), round(y, 3)] };
  }
  const raw = geom.type === 'Polygon' ? [geom.coordinates as Ring[]] : geom.type === 'MultiPolygon' ? (geom.coordinates as Ring[][]) : [];
  const polys = raw.map(rings => rings.map(r => closeRing(r)).filter((r): r is Ring => !!r)).filter(p => p.length);
  return polygonsToGeometry(polys);
}

/** Thins outlines evenly to roughly `maxVertices` in total. Rings stay closed. */
export function thinGeometry(g: Geometry, maxVertices: number): Geometry {
  if (!g || g.type === 'Point') return g;
  const polys = g.type === 'Polygon' ? [g.coordinates as Ring[]] : (g.coordinates as Ring[][]);
  const total = polys.reduce((n, p) => n + p.reduce((m, r) => m + r.length, 0), 0);
  if (total <= maxVertices) return g;
  const step = Math.ceil(total / maxVertices);
  const thin = (r: Ring): Ring => {
    const s = Math.min(step, Math.max(1, Math.floor((r.length - 1) / 4))); // never below a quadrilateral
    const out = r.slice(0, -1).filter((_, i) => i % s === 0);
    out.push([...out[0]]);
    return out;
  };
  return polygonsToGeometry(polys.map(p => p.map(thin)));
}

export function firstPoint(g: unknown): [number, number] | null {
  let c: unknown = (g as { coordinates?: unknown } | null)?.coordinates;
  while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
  return Array.isArray(c) && typeof c[0] === 'number' ? [c[0], c[1] as number] : null;
}
