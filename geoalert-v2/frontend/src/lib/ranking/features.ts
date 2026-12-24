/** Non-PII context features. A position is used only to pick a distance band and is never stored. */
import { coarsen } from '@/config/safety-invariants';
import { distanceToGeometryKm } from '@/lib/geo';
import type { CapAlert } from '@/types/cap-normalized';

export const HAZARDS = ['flood', 'storm', 'temperature', 'fire', 'quake', 'marine', 'air', 'other'] as const;
export type Hazard = (typeof HAZARDS)[number];

const PATTERNS: [Hazard, RegExp][] = [
  ['marine', /tsunami|surf|marine|rip current|gale|small craft|coastal|swell/i],
  ['flood', /flood|inundat/i],
  ['quake', /earthquake|seismic/i],
  ['fire', /fire|smoke/i],
  ['temperature', /heat|cold|frost|freeze|temperature/i],
  ['storm', /storm|cyclone|hurricane|typhoon|tornado|thunder|lightning|rain|snow|wind|hail/i],
  ['air', /air quality|dust|fog|haze|volcan/i],
];

export function hazardOf(a: CapAlert): Hazard {
  const text = `${a.info.event} ${a.category}`;
  return PATTERNS.find(([, re]) => re.test(text))?.[0] ?? 'other';
}

export type Position = { lat: number; lon: number } | null | undefined;

export function distanceKm(a: CapAlert, position: Position): number | null {
  if (!position || !a.area.geometry) return null;
  const km = distanceToGeometryKm(a.area.geometry, { lat: coarsen(position.lat), lon: coarsen(position.lon) });
  return Number.isFinite(km) ? km : null;
}

/** 0 near (<50 km), 1 regional (<200), 2 far, 3 unknown */
export const distanceBand = (km: number | null): number => (km === null ? 3 : km < 50 ? 0 : km < 200 ? 1 : 2);

/** 0 slow, 1 medium, 2 fast or unknown */
export function bandwidthTier(): number {
  const type = typeof navigator === 'undefined' ? undefined
    : (navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType;
  return type === 'slow-2g' || type === '2g' ? 0 : type === '3g' ? 1 : 2;
}

export interface Context { hourBucket: number; bandwidth: number; dismissals: number }

export const DIM = 1 + 4 + 3 + HAZARDS.length + 4 + 1;

export function featureVector(a: CapAlert, ctx: Context, position: Position): number[] {
  const x = new Array<number>(DIM).fill(0);
  x[0] = 1;
  x[1 + ctx.hourBucket] = 1;
  x[5 + ctx.bandwidth] = 1;
  x[8 + HAZARDS.indexOf(hazardOf(a))] = 1;
  x[8 + HAZARDS.length + distanceBand(distanceKm(a, position))] = 1;
  x[DIM - 1] = Math.min(ctx.dismissals, 10) / 10;
  return x;
}
