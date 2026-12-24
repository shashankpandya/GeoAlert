/** Phase 1 deterministic score: urgency × severity × certainty × proximity × source trust. Range (0, 1]. */
import type { Authority, CapAlert, CapCertainty, CapSeverity, CapUrgency } from '@/types/cap-normalized';
import { distanceKm, type Position } from './features';

const URGENCY: Record<CapUrgency, number> = { Immediate: 1, Expected: 0.8, Future: 0.6, Unknown: 0.5, Past: 0.2 };
const SEVERITY: Record<CapSeverity, number> = { Extreme: 1, Severe: 0.8, Moderate: 0.55, Minor: 0.3, Unknown: 0.35 };
const CERTAINTY: Record<CapCertainty, number> = { Observed: 1, Likely: 0.85, Possible: 0.6, Unknown: 0.5, Unlikely: 0.25 };
const TRUST: Record<Authority, number> = { official: 1, observational: 0.8, community: 0.4 };

export function proximity(km: number | null): number {
  if (km === null) return 0.5;
  return km === 0 ? 1 : km < 50 ? 0.85 : km < 200 ? 0.6 : km < 1000 ? 0.35 : 0.2;
}

export function baselineScore(a: CapAlert, position: Position, now = Date.now()): number {
  const composite = URGENCY[a.urgency] * SEVERITY[a.severity] * CERTAINTY[a.certainty]
    * proximity(position ? distanceKm(a, position) : null) * TRUST[a.authority];
  // Newer first among equals.
  const ageHours = Math.max(0, (now - Date.parse(a.sent)) / 3.6e6);
  return composite + (Number.isFinite(ageHours) ? 1e-6 / (1 + ageHours) : 0);
}
