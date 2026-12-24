/** Doubly robust off-policy evaluation over locally logged choices of the first learnable item. */
import type { Decision } from './order';

export interface LoggedEvent extends Decision { reward: number }

export interface OpeResult {
  /** Estimated mean reward of the target policy */
  value: number;
  n: number;
  /** Share of events where the target picks what was actually shown. Low means the estimate rests on the reward model. */
  matched: number;
}

export function doublyRobust(
  log: LoggedEvent[],
  policy: (candidates: number[][]) => number,
  rewardModel: (x: number[]) => number,
  minPropensity = 0.01,
): OpeResult {
  let sum = 0, n = 0, matched = 0;
  for (const e of log) {
    if (!(e.propensity > 0) || !e.candidates[e.chosen]) continue;
    const target = policy(e.candidates);
    if (!e.candidates[target]) continue;
    let v = rewardModel(e.candidates[target]);
    if (target === e.chosen) {
      v += (e.reward - rewardModel(e.candidates[e.chosen])) / Math.max(minPropensity, e.propensity);
      matched += 1;
    }
    sum += v;
    n += 1;
  }
  return { value: n ? sum / n : NaN, n, matched: n ? matched / n : 0 };
}
