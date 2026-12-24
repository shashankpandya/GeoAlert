/**
 * Notification lead-time choice. Library only: the app sends no push notifications yet.
 * Protected warnings are always immediate and are never learned from.
 */
import { isLearnable } from '@/config/safety-invariants';
import type { CapAlert } from '@/types/cap-normalized';
import type { Model } from './model';

export type TimingFeedback = 'NOW' | 'LATER' | 'DISMISS';
export const TIMING_REWARD: Record<TimingFeedback, number> = { NOW: 1, LATER: -0.5, DISMISS: -2 };
/** Upper edge of each 10-minute bin across 0–60 minutes before onset */
export const LEAD_BINS = [10, 20, 30, 40, 50, 60] as const;
const DEFAULT_BIN = 2;

export type LeadChoice = { immediate: true } | { immediate: false; bin: number; leadMinutes: number };

export function chooseLead(a: CapAlert, m: Model): LeadChoice {
  if (!isLearnable(a)) return { immediate: true };
  // Untried bins score 0; the default wins ties.
  const mean = ([sum, n]: [number, number]) => sum / (n + 1);
  let best = DEFAULT_BIN;
  m.timing.forEach((t, i) => { if (mean(t) > mean(m.timing[best])) best = i; });
  return { immediate: false, bin: best, leadMinutes: LEAD_BINS[best] };
}

export function updateTiming(m: Model, bin: number, feedback: TimingFeedback): void {
  if (!m.timing[bin]) return;
  m.timing[bin] = [m.timing[bin][0] + TIMING_REWARD[feedback], m.timing[bin][1] + 1];
}
