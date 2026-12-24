import type { CapAlert, FeedId } from '@/types/cap-normalized';

export interface LoadContext {
  /** Optional detail (polygons, zone shapes) must not be started after this time. */
  deadline: number;
}

export interface LoadResult {
  alerts: CapAlert[];
  httpStatus: number;
  etag: string | null;
  notModified: boolean;
  lastPublishedAt: string | null;
  /** True when some detail is still to be fetched, so the next refresh should come sooner. */
  partial?: boolean;
}

export interface FeedAdapter {
  id: FeedId;
  name: string;
  url: string;
  ttlSec: number;
  staleAfterSec: number;
  load(ctx: LoadContext): Promise<LoadResult>;
}
