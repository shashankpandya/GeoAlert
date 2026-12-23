import type { Alert, AlertsResponse } from '@/types';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export const SEVERITY_ORDER = ['extreme', 'severe', 'moderate', 'minor'] as const;

const PAGE = 200; // the API's per-request maximum

/**
 * Fetch active alerts, following pagination so nothing is silently dropped
 * (the API returns newest first and at most 200 per request).
 * Throws on network/HTTP failure so callers can show a real error state.
 */
export async function fetchAlertsPaged(max = 1000, timeoutMs = 12000, init?: RequestInit): Promise<{ alerts: Alert[]; total: number }> {
  const get = async (offset: number): Promise<AlertsResponse> => {
    const res = await fetch(`${API_BASE}/api/alerts?limit=${PAGE}&offset=${offset}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`API ${res.status}`);
    return res.json();
  };
  const first = await get(0);
  const total = first.metadata?.total ?? first.alerts.length;
  const offsets: number[] = [];
  for (let o = PAGE; o < Math.min(total, max); o += PAGE) offsets.push(o);
  const rest = await Promise.all(offsets.map(get));
  return { alerts: [first.alerts, ...rest.map(r => r.alerts)].flat().slice(0, max), total };
}

export async function fetchAlerts(max = 1000, timeoutMs = 12000): Promise<Alert[]> {
  return (await fetchAlertsPaged(max, timeoutMs)).alerts;
}

/** Human-friendly relative time: "just now", "12 min ago", "3 h ago", "2 d ago". */
export function timeAgo(iso: string, now = Date.now()): string {
  // Some warnings are issued ahead of time (e.g. fog warnings for tomorrow).
  const ahead = Math.round((new Date(iso).getTime() - now) / 60000);
  if (ahead > 5) return ahead < 60 ? `starts in ${ahead} min` : ahead < 48 * 60 ? `starts in ${Math.floor(ahead / 60)} h` : `starts in ${Math.floor(ahead / 1440)} d`;
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

/** Friendly message for a failed fetch — never leaks dev-only instructions in production. */
export function describeFetchError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const network = /fetch|Failed|abort|timeout|network/i.test(msg);
  if (network) {
    return process.env.NODE_ENV === 'production'
      ? 'The alert service is waking up or unreachable. It usually recovers within 30 seconds.'
      : 'Backend offline — run: uvicorn app.main:app --port 8000';
  }
  return `The alert service returned an error (${msg}).`;
}
