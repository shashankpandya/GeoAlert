/** LinUCB (shared linear model) with a tiny neural ε-greedy head as fallback. Pure functions over plain data. */
import { DIM, HAZARDS, type Hazard } from './features';
import type { FeedbackKind } from './index';

export const REWARD: Record<FeedbackKind, number> = { open_guidance: 1, dismiss: -2, mute_category: -5 };
export const ALPHA = 0.5;
export const EPSILON = 0.1;
const HIDDEN = 8;
const LR = 0.02;
const MAX_ADJUST = 0.3;
const MUTE_PENALTY = 0.5;

export interface Model {
  version: 1;
  n: number;
  aInv: number[][];
  b: number[];
  theta: number[];
  w1: number[][];
  w2: number[];
  errLin: number;
  errLinBest: number;
  errNet: number;
  dismissals: number[];
  muted: Hazard[];
  /** [sum of rewards, count] per 10-minute lead-time bin */
  timing: [number, number][];
}

export function freshModel(): Model {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.2;
  return {
    version: 1, n: 0,
    aInv: Array.from({ length: DIM }, (_, i) => Array.from({ length: DIM }, (_, j) => (i === j ? 1 : 0))),
    b: new Array(DIM).fill(0),
    theta: new Array(DIM).fill(0),
    w1: Array.from({ length: HIDDEN }, () => Array.from({ length: DIM }, rand)),
    w2: new Array(HIDDEN).fill(0),
    errLin: 0, errLinBest: Infinity, errNet: 0,
    dismissals: [], muted: [],
    timing: Array.from({ length: 6 }, () => [0, 0] as [number, number]),
  };
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
const matVec = (m: number[][], v: number[]) => m.map(row => dot(row, v));

function net(m: Model, x: number[]) {
  const h = m.w1.map(row => Math.tanh(dot(row, x)));
  return { h, y: dot(m.w2, h) };
}

/** The neural head takes over only when the linear error has risen and the network is doing better. */
export const neuralActive = (m: Model): boolean => m.n >= 30 && m.errLin > 1.25 * m.errLinBest && m.errNet < m.errLin;

export function predict(m: Model, x: number[], explore = false): number {
  if (neuralActive(m)) return net(m, x).y;
  const mean = dot(m.theta, x);
  return explore ? mean + ALPHA * Math.sqrt(Math.max(0, dot(x, matVec(m.aInv, x)))) : mean;
}

/** Bounded nudge to the baseline score. Non-finite predictions count as no opinion. */
export function adjustment(m: Model, x: number[], hazard: Hazard, explore = false): number {
  const p = predict(m, x, explore);
  const learned = Number.isFinite(p) ? MAX_ADJUST * Math.tanh(p / 2) : 0;
  return learned - (m.muted.includes(hazard) ? MUTE_PENALTY : 0);
}

export function update(m: Model, x: number[], reward: number): void {
  const r = Math.min(1, Math.max(-5, Number.isFinite(reward) ? reward : 0));

  const lin = (dot(m.theta, x) - r) ** 2;
  const { h, y } = net(m, x);
  const decay = m.n === 0 ? 0 : 0.9;
  m.errLin = decay * m.errLin + (1 - decay) * lin;
  m.errNet = decay * m.errNet + (1 - decay) * (y - r) ** 2;
  m.n += 1;
  if (m.n >= 20) m.errLinBest = Math.min(m.errLinBest, m.errLin);

  // Sherman–Morrison keeps the inverse current in O(d²).
  const ax = matVec(m.aInv, x);
  const denom = 1 + dot(x, ax);
  m.aInv = m.aInv.map((row, i) => row.map((v, j) => v - (ax[i] * ax[j]) / denom));
  m.b = m.b.map((v, i) => v + r * x[i]);
  m.theta = matVec(m.aInv, m.b);

  const err = Math.min(3, Math.max(-3, y - r));
  m.w1 = m.w1.map((row, k) => {
    const g = err * m.w2[k] * (1 - h[k] ** 2);
    return row.map((w, i) => w - LR * g * x[i]);
  });
  m.w2 = m.w2.map((w, k) => w - LR * err * h[k]);
}

export function mute(m: Model, hazard: Hazard): void {
  if (HAZARDS.includes(hazard) && !m.muted.includes(hazard)) m.muted.push(hazard);
}
