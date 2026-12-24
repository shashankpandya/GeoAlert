/** Per-feed caching, circuit breaker, exponential backoff and stale-while-error. State lives in this server instance. */
import { isExpired } from '@/config/safety-invariants';
import type { CapAlert } from '@/types/cap-normalized';
import type { CircuitState, FeedHealth, FeedState } from '@/types/feed-health';
import { HttpError } from './http';
import { isRetained } from './normalize';
import type { FeedAdapter, LoadResult } from './feeds/types';

const OPEN_AFTER = 3;
const BACKOFF_BASE = 15_000;
const BACKOFF_MAX = 15 * 60_000;
/** Longest a request waits for a feed; the fetch carries on for the next request. */
export const WAIT_MS = 12_000;
const WORK_MS = 7500;

export const backoffMs = (failures: number) => Math.min(BACKOFF_BASE * 2 ** Math.max(0, failures - 1), BACKOFF_MAX);

/** Sources drop alerts once they expire; hold on to those for a while unless replaced or cancelled. */
function carryExpired(previous: CapAlert[], next: CapAlert[]): CapAlert[] {
  const known = new Set(next.flatMap(a => [a.identifier, ...a.references]));
  return previous.filter(a => a.expires && isExpired(a) && isRetained(a.expires) && !known.has(a.identifier));
}

export class FeedRunner {
  private result: LoadResult | null = null;
  private failures = 0;
  private nextAt = 0;
  private inflight: Promise<void> | null = null;
  private httpStatus: number | null = null;
  private latencyMs: number | null = null;
  private lastAttemptAt: number | null = null;
  private lastSuccessAt: number | null = null;
  private error: string | null = null;

  constructor(readonly adapter: FeedAdapter) {}

  get circuit(): CircuitState {
    if (this.failures < OPEN_AFTER) return 'closed';
    return Date.now() < this.nextAt ? 'open' : 'half-open';
  }

  private async refresh(): Promise<void> {
    const started = Date.now();
    this.lastAttemptAt = started;
    try {
      const r = await this.adapter.load({ deadline: started + WORK_MS });
      this.result = { ...r, alerts: [...r.alerts, ...carryExpired(this.result?.alerts ?? [], r.alerts)] };
      this.failures = 0;
      this.error = null;
      this.httpStatus = r.httpStatus;
      this.lastSuccessAt = Date.now();
      this.nextAt = Date.now() + (r.partial ? Math.min(20_000, this.adapter.ttlSec * 1000) : this.adapter.ttlSec * 1000);
    } catch (e) {
      this.failures++;
      this.httpStatus = e instanceof HttpError ? e.status : null;
      this.error = e instanceof Error ? e.message : 'unknown error';
      this.nextAt = Date.now() + backoffMs(this.failures);
    } finally {
      this.latencyMs = Date.now() - started;
    }
  }

  async get(waitMs = WAIT_MS): Promise<{ alerts: CapAlert[]; health: FeedHealth }> {
    if (!this.inflight && Date.now() >= this.nextAt) {
      this.inflight = this.refresh().finally(() => { this.inflight = null; });
    }
    // Serve cached data at once; only a cold instance waits.
    if (this.inflight && !this.result) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([this.inflight, new Promise<void>(r => { timer = setTimeout(r, waitMs); })]);
      clearTimeout(timer);
    } else if (this.inflight && this.isStale()) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([this.inflight, new Promise<void>(r => { timer = setTimeout(r, waitMs); })]);
      clearTimeout(timer);
    }
    const health = this.health();
    const alerts = (this.result?.alerts ?? [])
      .filter(a => isRetained(a.expires))
      .map(a => (health.stale ? { ...a, stale: true } : a));
    return { alerts, health };
  }

  private isStale(): boolean {
    return !!this.lastSuccessAt && Date.now() - this.lastSuccessAt > this.adapter.staleAfterSec * 1000;
  }

  health(): FeedHealth {
    const active = this.result?.alerts.filter(a => !isExpired(a)).length ?? 0;
    const stale = this.isStale() || (this.failures > 0 && !!this.result);
    const state: FeedState = !this.result
      ? (this.failures ? 'down' : 'stale')
      : stale ? 'stale' : active ? 'ok' : 'empty';
    const iso = (t: number | null) => (t ? new Date(t).toISOString() : null);
    return {
      feed: this.adapter.id, name: this.adapter.name, url: this.adapter.url, state,
      httpStatus: this.httpStatus, latencyMs: this.latencyMs, etag: this.result?.etag ?? null,
      lastAttemptAt: iso(this.lastAttemptAt), lastSuccessAt: iso(this.lastSuccessAt),
      lastPublishedAt: this.result?.lastPublishedAt ?? null,
      notModified: this.result?.notModified ?? false,
      stale: stale || !this.result, staleAfterSec: this.adapter.staleAfterSec, circuit: this.circuit,
      alertCount: active,
      error: this.error ?? (this.result ? null : 'first fetch still in progress'),
    };
  }
}
