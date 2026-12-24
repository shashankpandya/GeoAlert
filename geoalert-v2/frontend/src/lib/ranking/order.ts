/** The only place learned scores touch ordering. Everything leaves through safetyOrder. */
import { isLearnable, safetyOrder } from '@/config/safety-invariants';
import type { CapAlert } from '@/types/cap-normalized';
import { baselineScore } from './baseline';
import { bandwidthTier, featureVector, hazardOf, type Context, type Position } from './features';
import { adjustment, EPSILON, type Model } from './model';

export interface Decision { candidates: number[][]; chosen: number; propensity: number }
export interface Ranked {
  alerts: CapAlert[];
  features: Map<string, number[]>;
  /** Choice of the first learnable item, with its probability, for off-policy evaluation */
  decision: (Decision & { id: string }) | null;
}

export const DAY_MS = 86_400_000;

export function contextFor(m: Model | null, now: number): Context {
  return {
    hourBucket: Math.floor(new Date(now).getHours() / 6),
    bandwidth: bandwidthTier(),
    dismissals: m ? m.dismissals.filter(t => now - t < DAY_MS).length : 0,
  };
}

const MAX_CANDIDATES = 20;

export function orderWithModel(
  alerts: CapAlert[], m: Model | null, position: Position,
  opts: { now?: number; explore?: boolean; random?: () => number } = {},
): Ranked {
  const { now = Date.now(), explore = false, random = Math.random } = opts;
  const ctx = contextFor(m, now);
  const features = new Map<string, number[]>();
  const scores = new Map<CapAlert, number>();
  for (const a of alerts) {
    let s = baselineScore(a, position, now);
    if (m && isLearnable(a)) {
      const x = featureVector(a, ctx, position);
      features.set(a.id, x);
      s += adjustment(m, x, hazardOf(a), explore);
    }
    scores.set(a, s);
  }

  const greedy = safetyOrder(alerts, a => scores.get(a) ?? 0);
  if (!m) return { alerts: greedy, features, decision: null };
  const first = greedy.findIndex(isLearnable);
  const pool = first < 0 ? [] : greedy.slice(first, first + MAX_CANDIDATES).filter(isLearnable);
  if (pool.length === 0) return { alerts: greedy, features, decision: null };

  // ε-greedy on the first learnable slot, so logged propensities are exact.
  let pick = 0;
  if (explore && random() < EPSILON) pick = Math.floor(random() * pool.length);
  const top = pool[pick];
  const ordered = pick === 0 ? greedy : safetyOrder(alerts, a => (a === top ? Number.MAX_VALUE : scores.get(a) ?? 0));
  const propensity = explore ? EPSILON / pool.length + (pick === 0 ? 1 - EPSILON : 0) : 1;
  return {
    alerts: ordered, features,
    decision: { id: top.id, chosen: pick, propensity, candidates: pool.map(a => features.get(a.id)!) },
  };
}
