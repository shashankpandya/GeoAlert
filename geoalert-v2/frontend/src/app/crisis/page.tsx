import Link from 'next/link';
import type { Metadata } from 'next';
import type { Alert, AlertsResponse, MinimalAlert, Severity } from '@/types';
import { API_BASE } from '@/lib/api';
import { CrisisAlertCard, SEV_LABEL } from '@/components/CrisisAlertCard';
import { CrisisOfflineFallback } from '@/components/CrisisOfflineFallback';

export const metadata: Metadata = {
  title: 'Crisis Mode — Active Alerts',
  description: 'Text-only emergency alert view for low-bandwidth crisis situations',
};

// Always render fresh — stale emergency data is worse than a slow page.
export const dynamic = 'force-dynamic';

interface PageProps { searchParams: Promise<{ page?: string; severity?: string }>; }

const PAGE_SIZE = 20;
const ORDER: Severity[] = ['extreme', 'severe', 'moderate', 'minor'];

function toMinimal(a: Alert): MinimalAlert {
  return {
    id: String(a.id), severity: a.severity, event: a.event, headline: a.headline,
    instruction: a.instruction || '', source: a.source?.classification ?? 'community',
    areas: a.areas || [], effective: a.effective as string, expires: a.expires as string,
    isStale: a.metadata?.isStale ?? false,
  };
}

async function loadAlerts(): Promise<{ alerts: MinimalAlert[] } | { error: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/alerts?limit=200`, { cache: 'no-store', signal: AbortSignal.timeout(9000) });
    if (!res.ok) return { error: `The alert service responded with an error (${res.status}).` };
    const data: AlertsResponse = await res.json();
    const alerts = data.alerts.map(toMinimal)
      .sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || +new Date(b.effective) - +new Date(a.effective));
    return { alerts };
  } catch {
    return { error: 'The alert service could not be reached.' };
  }
}

function qs(params: Record<string, string | number | undefined>) {
  const u = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '' && v !== 1) u.set(k, String(v)); });
  const s = u.toString();
  return `/crisis${s ? `?${s}` : ''}`;
}

export default async function CrisisPage({ searchParams }: PageProps) {
  const p = await searchParams;
  const sev = ORDER.includes(p.severity as Severity) ? (p.severity as Severity) : undefined;
  const result = await loadAlerts();
  const all = 'alerts' in result ? result.alerts : [];
  const counts = ORDER.reduce<Record<string, number>>((acc, s) => ({ ...acc, [s]: all.filter(a => a.severity === s).length }), {});
  const filtered = sev ? all.filter(a => a.severity === sev) : all;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(totalPages, Math.max(1, parseInt(p.page ?? '1', 10) || 1));
  const alerts = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div style={{ background: 'var(--bg)', minHeight: 'calc(100dvh - var(--nav-h))' }}>
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 20px 48px' }}>
        <header style={{ marginBottom: 16 }}>
          <h1 className="ga-page-title">Crisis Mode</h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: 4 }}>
            Text-only view that loads fast on any connection.
            {'alerts' in result && ` ${all.length} active alert${all.length === 1 ? '' : 's'}, most severe first.`}
          </p>
        </header>

        <aside role="note" style={{
          padding: '12px 16px', marginBottom: 16, borderRadius: 'var(--radius-md)',
          background: 'var(--sev-extreme-bg)', color: 'var(--sev-extreme-text)', border: '1px solid var(--sev-extreme)',
          fontSize: '0.9rem', lineHeight: 1.5,
        }}>
          <strong>In immediate danger?</strong> Call your local emergency number first
          (US/Canada 911 · EU &amp; India 112 · UK 999 · Australia 000). This page is informational.
        </aside>

        {'error' in result ? (
          <>
            <div role="alert" style={{ padding: '14px 16px', marginBottom: 20, borderRadius: 'var(--radius-md)', background: 'var(--sev-moderate-bg)', color: 'var(--sev-moderate-text)', border: '1px solid var(--sev-moderate)' }}>
              <strong style={{ display: 'block', marginBottom: 2 }}>Live alerts are unavailable right now</strong>
              {result.error} Do not assume there are no alerts — check your local official channels (radio, TV, local authority).
              <div style={{ marginTop: 10 }}>
                <Link href="/crisis" prefetch={false} className="ga-btn ga-btn-sm ga-btn-primary">Try again</Link>
              </div>
            </div>
            <CrisisOfflineFallback />
          </>
        ) : (
          <>
            {all.length > 0 && (
              <nav aria-label="Filter by severity" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                <Link href="/crisis" className={`ga-filter-pill${!sev ? ' active' : ''}`} aria-current={!sev ? 'true' : undefined}>All ({all.length})</Link>
                {ORDER.filter(s => counts[s] > 0).map(s => (
                  <Link key={s} href={qs({ severity: s })} className={`ga-filter-pill${sev === s ? ' active' : ''}`} aria-current={sev === s ? 'true' : undefined}>
                    <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: `var(--sev-${s})` }} />
                    {SEV_LABEL[s]} ({counts[s]})
                  </Link>
                ))}
              </nav>
            )}

            {alerts.length === 0 ? (
              <div className="ga-card" style={{ padding: '36px 24px', textAlign: 'center' }}>
                <p style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: 6 }}>No active alerts reported</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, maxWidth: 440, margin: '0 auto 14px' }}>
                  Our sources currently list nothing{sev ? ` at ${SEV_LABEL[sev]} severity` : ''}. Conditions can change quickly — reload to check again.
                </p>
                {sev && <Link href="/crisis" className="ga-btn ga-btn-ghost">Show all severities</Link>}
              </div>
            ) : (
              <ol aria-label="Emergency alerts" style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
                {alerts.map(a => <li key={a.id}><CrisisAlertCard a={a} /></li>)}
              </ol>
            )}

            {totalPages > 1 && (
              <nav aria-label="Pagination" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 24, flexWrap: 'wrap' }}>
                {page > 1
                  ? <Link href={qs({ severity: sev, page: page - 1 })} className="ga-btn ga-btn-ghost" rel="prev">← Previous</Link>
                  : <span className="ga-btn ga-btn-ghost" aria-disabled="true" style={{ opacity: .4, pointerEvents: 'none' }}>← Previous</span>}
                <span style={{ padding: '0 12px', fontSize: '0.85rem', color: 'var(--text-muted)' }} aria-current="page">Page {page} of {totalPages}</span>
                {page < totalPages
                  ? <Link href={qs({ severity: sev, page: page + 1 })} className="ga-btn ga-btn-ghost" rel="next">Next →</Link>
                  : <span className="ga-btn ga-btn-ghost" aria-disabled="true" style={{ opacity: .4, pointerEvents: 'none' }}>Next →</span>}
              </nav>
            )}
          </>
        )}

        <p style={{ marginTop: 28, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Want the map? <Link href="/map">Open the Live Map</Link>.
        </p>
      </div>
    </div>
  );
}
