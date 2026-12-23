import type { Alert, AlertsResponse } from '@/types';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export const SEVERITY_ORDER = ['extreme', 'severe', 'moderate', 'minor'] as const;

/** Fetch active alerts. Throws on network/HTTP failure so callers can show a real error state. */
export async function fetchAlerts(limit = 200, timeoutMs = 10000): Promise<Alert[]> {
  const res = await fetch(`${API_BASE}/api/alerts?limit=${limit}`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  const data: AlertsResponse = await res.json();
  return data.alerts;
}

/** Human-friendly relative time: "just now", "12 min ago", "3 h ago", "2 d ago". */
export function timeAgo(iso: string, now = Date.now()): string {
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
