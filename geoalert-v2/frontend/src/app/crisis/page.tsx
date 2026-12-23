import Link from 'next/link';
import type { Metadata } from 'next';
import type { Alert, AlertsResponse, Severity } from '@/types';
import { API_BASE } from '@/lib/api';
import { compactGeometry } from '@/lib/geo';
import { EMERGENCY_NUMBERS } from '@/lib/guidance';
import { CrisisBoard, type BoardAlert } from '@/components/CrisisBoard';
import { CrisisOfflineFallback } from '@/components/CrisisOfflineFallback';

export const metadata: Metadata = {
  title: 'Crisis Mode — Active Alerts',
  description: 'Fast, text-first emergency alerts with near-me checks, safety guidance and offline saving',
};

// Always render fresh — stale emergency data is worse than a slow page.
export const dynamic = 'force-dynamic';

const ORDER: Severity[] = ['extreme', 'severe', 'moderate', 'minor'];

function toBoard(a: Alert): BoardAlert {
  const c = compactGeometry(a.geometry);
  return {
    id: String(a.id), severity: a.severity, event: a.event, headline: a.headline,
    instruction: a.instruction || '', source: a.source?.classification ?? 'community',
    areas: a.areas || [], effective: a.effective as string, expires: a.expires as string,
    isStale: a.metadata?.isStale ?? false, geo: c?.geometry, approx: c?.approx,
  };
}

async function loadAlerts(): Promise<{ alerts: BoardAlert[] } | { error: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/alerts?limit=200`, { cache: 'no-store', signal: AbortSignal.timeout(9000) });
    if (!res.ok) return { error: `The alert service responded with an error (${res.status}).` };
    const data: AlertsResponse = await res.json();
    const alerts = data.alerts.map(toBoard)
      .sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || +new Date(b.effective) - +new Date(a.effective));
    return { alerts };
  } catch {
    return { error: 'The alert service could not be reached.' };
  }
}

export default async function CrisisPage() {
  const result = await loadAlerts();
  const fetchedAt = new Date().toISOString();

  return (
    <div style={{ background: 'var(--bg)', minHeight: 'calc(100dvh - var(--nav-h))' }}>
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 20px 48px' }}>
        <header style={{ marginBottom: 16 }}>
          <h1 className="ga-page-title">Crisis Mode</h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: 4 }}>
            A fast, text-first view of active alerts. {'alerts' in result && `${result.alerts.length} active right now.`}
          </p>
        </header>

        <aside role="note" style={{
          padding: '12px 16px', marginBottom: 16, borderRadius: 'var(--radius-md)',
          background: 'var(--sev-extreme-bg)', color: 'var(--sev-extreme-text)', border: '1px solid var(--sev-extreme)',
          fontSize: '0.92rem', lineHeight: 1.5,
        }}>
          <strong>In immediate danger? Call your local emergency number first.</strong> This page is informational only.
          <details style={{ marginTop: 6 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Emergency numbers by region</summary>
            <ul style={{ margin: '6px 0 0 18px', listStyle: 'disc' }}>
              {EMERGENCY_NUMBERS.map(e => <li key={e.region}><strong>{e.number}</strong> — {e.region}{e.note ? ` (${e.note})` : ''}</li>)}
            </ul>
          </details>
        </aside>

        {'error' in result ? (
          <>
            <div role="alert" style={{ padding: '14px 16px', marginBottom: 20, borderRadius: 'var(--radius-md)', background: 'var(--sev-moderate-bg)', color: 'var(--sev-moderate-text)', border: '1px solid var(--sev-moderate)' }}>
              <strong style={{ display: 'block', marginBottom: 2 }}>Live alerts are unavailable right now</strong>
              {result.error} Do not assume there are no alerts — check your local official channels (radio, TV, local authority).
              <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Link href="/crisis" prefetch={false} className="ga-btn ga-btn-sm ga-btn-primary">Try again</Link>
                <Link href="/status" className="ga-btn ga-btn-sm ga-btn-ghost">Check system status</Link>
              </div>
            </div>
            <CrisisOfflineFallback />
          </>
        ) : (
          <CrisisBoard alerts={result.alerts} fetchedAt={fetchedAt} />
        )}

        <p className="ga-no-print" style={{ marginTop: 28, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Want the map? <Link href="/map">Open the Live Map</Link>.
        </p>
      </div>
    </div>
  );
}
