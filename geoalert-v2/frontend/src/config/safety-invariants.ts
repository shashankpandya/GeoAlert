/**
 * Safety invariants. Owned by the orchestrator; no ranking, learning or UI code may work around them.
 */
import type { CapAlert, CapSeverity, CapUrgency } from '@/types/cap-normalized';

export const SEVERITY_RANK: Record<CapSeverity, number> = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1, Unknown: 0 };
export const URGENCY_RANK: Record<CapUrgency, number> = { Immediate: 4, Expected: 3, Future: 2, Unknown: 1, Past: 0 };

export const SEVERITY_LABEL: Record<CapSeverity, string> = {
  Extreme: 'Extreme', Severe: 'Severe', Moderate: 'Moderate', Minor: 'Minor', Unknown: 'Unrated',
};

/** Coordinates are rounded to 0.01° (about 1 km) before any use. */
export const coarsen = (deg: number): number => Math.round(deg * 100) / 100;

const EVACUATE = /\bevacuat/i;

/** An official evacuation instruction, in any language block. */
export function isEvacuation(a: CapAlert): boolean {
  return [a.info, ...a.otherInfo].some(i => i.response.includes('Evacuate') || EVACUATE.test(i.instruction));
}

/**
 * Protected warnings are never suppressed, delayed, downgraded, rewritten, or ranked below anything
 * that is not protected. Learning code never sees them.
 */
export function isProtected(a: CapAlert): boolean {
  return a.authority === 'official' && a.msgType !== 'Cancel'
    && (a.severity === 'Extreme' || a.urgency === 'Immediate' || isEvacuation(a));
}

/** Only Moderate, Minor and Unrated items that are not protected may be re-ordered by learning. */
export function isLearnable(a: CapAlert): boolean {
  return !isProtected(a) && SEVERITY_RANK[a.severity] <= SEVERITY_RANK.Moderate;
}

/** Community reports cannot claim warning-grade levels. Applied at ingestion. */
export function capCommunity(a: CapAlert): CapAlert {
  if (a.authority !== 'community') return a;
  return {
    ...a,
    severity: SEVERITY_RANK[a.severity] > SEVERITY_RANK.Moderate ? 'Moderate' : a.severity,
    urgency: a.urgency === 'Immediate' ? 'Unknown' : a.urgency,
    certainty: a.certainty === 'Observed' ? 'Possible' : a.certainty,
    info: { ...a.info, response: a.info.response.filter(r => r !== 'Evacuate') },
    otherInfo: a.otherInfo.map(i => ({ ...i, response: i.response.filter(r => r !== 'Evacuate') })),
  };
}

export function isExpired(a: CapAlert, now = Date.now()): boolean {
  return a.expires !== null && Date.parse(a.expires) <= now;
}

/**
 * Final ordering gate. Three tiers that learning cannot cross: protected warnings, then other
 * official Severe/Extreme, then everything else. `score` only orders items inside a tier.
 */
export function safetyTier(a: CapAlert): 0 | 1 | 2 {
  if (isProtected(a)) return 0;
  return isLearnable(a) ? 2 : 1;
}

export function safetyOrder(alerts: CapAlert[], score: (a: CapAlert) => number): CapAlert[] {
  const protectedScore = (a: CapAlert) =>
    SEVERITY_RANK[a.severity] * 1e13 + URGENCY_RANK[a.urgency] * 1e12 + Date.parse(a.sent) / 1e3;
  return alerts
    .map(a => {
      const tier = safetyTier(a);
      const s = tier === 0 ? protectedScore(a) : score(a);
      return { a, tier, s: Number.isFinite(s) ? s : 0 };
    })
    .sort((x, y) => x.tier - y.tier || y.s - x.s || x.a.id.localeCompare(y.a.id))
    .map(x => x.a);
}
