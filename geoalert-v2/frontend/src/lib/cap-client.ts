/** Shared contract: the only way browser code loads alerts. Same-origin, so no third party sees the request. */
import type { CapAlertsResponse } from '@/types/cap-normalized';

export async function fetchCapAlerts(opts: { region?: 'india' | 'world'; timeoutMs?: number } = {}): Promise<CapAlertsResponse> {
  const q = opts.region === 'india' ? '?region=india' : '';
  const res = await fetch(`/api/alerts${q}`, { signal: AbortSignal.timeout(opts.timeoutMs ?? 20000) });
  if (!res.ok) throw new Error(`Alert service error ${res.status}`);
  return res.json();
}
