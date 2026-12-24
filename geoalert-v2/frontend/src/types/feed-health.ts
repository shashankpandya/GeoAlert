/** Shared contract: health of each upstream feed, served at /v1/health. */
import type { FeedId } from './cap-normalized';

export type FeedState = 'ok' | 'empty' | 'stale' | 'down';
export type CircuitState = 'closed' | 'open' | 'half-open';

export interface FeedHealth {
  feed: FeedId;
  name: string;
  url: string;
  state: FeedState;
  httpStatus: number | null;
  latencyMs: number | null;
  etag: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  /** Newest publication time the source itself reports */
  lastPublishedAt: string | null;
  notModified: boolean;      // last success was a 304
  stale: boolean;
  staleAfterSec: number;
  circuit: CircuitState;
  alertCount: number;
  error: string | null;
}

export interface HealthResponse {
  status: 'ok' | 'degraded' | 'down';
  generatedAt: string;
  feeds: FeedHealth[];
}
