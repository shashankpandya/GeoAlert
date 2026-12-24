/** Server-only HTTP with conditional requests: an ETag or Last-Modified is replayed and a 304 reuses the body. */

const SITE = 'https://geoalert-natural-events-hub.vercel.app';

export function userAgent(): string {
  return `geoalert (${process.env.GEOALERT_CONTACT || SITE})`;
}

export class HttpError extends Error {
  constructor(readonly status: number | null, message: string) { super(message); }
}

export interface FetchResult {
  status: number;
  body: string;
  etag: string | null;
  notModified: boolean;
}

interface Entry { body: string; etag: string | null; lastModified: string | null; checkedAt: number }

const MAX_ENTRIES = 1500;
const cache = new Map<string, Entry>();

export function clearHttpCache(): void { cache.clear(); }

export interface FetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** Reuse the cached body without asking the server while it is younger than this. */
  maxAgeMs?: number;
}

export async function conditionalFetch(url: string, opts: FetchOptions = {}): Promise<FetchResult> {
  const hit = cache.get(url);
  if (hit && opts.maxAgeMs && Date.now() - hit.checkedAt < opts.maxAgeMs) {
    return { status: 200, body: hit.body, etag: hit.etag, notModified: true };
  }
  const headers: Record<string, string> = { 'User-Agent': userAgent(), ...opts.headers };
  if (hit?.etag) headers['If-None-Match'] = hit.etag;
  else if (hit?.lastModified) headers['If-Modified-Since'] = hit.lastModified;

  let res: Response;
  try {
    res = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(opts.timeoutMs ?? 12000) });
  } catch (e) {
    throw new HttpError(null, e instanceof Error && e.name === 'TimeoutError' ? 'timed out' : 'network error');
  }
  if (res.status === 304 && hit) {
    hit.checkedAt = Date.now();
    return { status: 304, body: hit.body, etag: hit.etag, notModified: true };
  }
  if (!res.ok) throw new HttpError(res.status, `HTTP ${res.status}`);
  let body: string;
  try { body = await res.text(); } catch { throw new HttpError(res.status, 'body could not be read'); }
  const etag = res.headers.get('etag');
  cache.delete(url);
  cache.set(url, { body, etag, lastModified: res.headers.get('last-modified'), checkedAt: Date.now() });
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  return { status: res.status, body, etag, notModified: false };
}

export function parseJson<T>(body: string): T {
  try { return JSON.parse(body) as T; } catch { throw new HttpError(200, 'response was not valid JSON'); }
}

/** Run tasks a few at a time, starting no new one after the deadline. */
export async function pool<T>(items: T[], size: number, deadline: number, fn: (item: T) => Promise<void>): Promise<number> {
  let next = 0;
  const worker = async () => {
    while (next < items.length && Date.now() < deadline) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return items.length - next; // left for a later refresh
}
