'use client';

/** Public, read-only: what /v1/health reports, plus what is stored on this device. */
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { loadSavedAlerts, deleteSavedAlerts, loadLocation, forgetLocation } from '@/lib/local-db';
import { useOnlineStatus } from '@/components/OfflineIndicator';
import { absoluteTime, relativeAge, viewerTimeZone } from '@/lib/time-format';
import type { FeedHealth, FeedState, HealthResponse } from '@/types/feed-health';

const STATE: Record<FeedState, { mark: string; label: string; color: string }> = {
  ok: { mark: '●', label: 'Working', color: 'var(--sev-minor-text)' },
  empty: { mark: '○', label: 'Reachable, no alerts', color: 'var(--text-secondary)' },
  stale: { mark: '◆', label: 'Out of date', color: 'var(--sev-moderate-text)' },
  down: { mark: '▲', label: 'Unreachable', color: 'var(--sev-extreme-text)' },
};

const HEADLINE: Record<HealthResponse['status'], string> = {
  ok: 'All feeds are responding',
  degraded: 'Some feeds are not up to date',
  down: 'No feed can be reached',
};

function when(iso: string | null): React.ReactNode {
  if (!iso) return 'Not reported';
  return <time dateTime={iso}>{relativeAge(iso)}<br /><span style={{ color: 'var(--text-muted)' }}>{absoluteTime(iso, viewerTimeZone())}</span></time>;
}

const cell: React.CSSProperties = { padding: '10px 12px', textAlign: 'left', verticalAlign: 'top', borderTop: '1px solid var(--border)' };

function Row({ f }: { f: FeedHealth }) {
  const s = STATE[f.state];
  return (
    <tr>
      <th scope="row" style={{ ...cell, fontWeight: 700 }}>{f.name}</th>
      <td style={{ ...cell, color: s.color, fontWeight: 700 }}>
        <span aria-hidden="true">{s.mark} </span>{s.label}
        {f.error && <div style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{f.error}</div>}
      </td>
      <td style={cell}>{f.alertCount}</td>
      <td style={cell}>{f.httpStatus ?? 'No response'}</td>
      <td style={cell}>{f.latencyMs === null ? 'Not measured' : `${f.latencyMs} ms`}</td>
      <td style={cell}>{when(f.lastSuccessAt)}</td>
      <td style={cell}>{when(f.lastPublishedAt)}</td>
      <td style={cell}>{f.notModified ? 'Unchanged (304)' : f.etag ? 'ETag held' : 'No ETag'}</td>
      <td style={cell}>{f.circuit === 'closed' ? 'Normal' : f.circuit === 'open' ? 'Paused after failures' : 'Retrying'}</td>
    </tr>
  );
}

export default function StatusPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [failed, setFailed] = useState(false);

  const run = useCallback(async () => {
    try {
      const res = await fetch('/v1/health', { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(String(res.status));
      setHealth(await res.json());
      setFailed(false);
    } catch { setFailed(true); }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount, then poll
    run();
    const iv = setInterval(run, 30000);
    return () => clearInterval(iv);
  }, [run]);

  return (
    <div style={{ padding: 'clamp(16px, 4vw, 28px) 16px 48px', maxWidth: 1100, margin: '0 auto' }}>
      <h1 className="ga-page-title">System status</h1>
      <p role="status" style={{ fontSize: '1.15rem', fontWeight: 700, margin: '12px 0 4px' }}>
        {failed ? 'The status service cannot be reached' : health ? HEADLINE[health.status] : 'Checking the feeds…'}
      </p>
      <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 16 }}>
        {health && <>Checked {relativeAge(health.generatedAt)} ({absoluteTime(health.generatedAt, viewerTimeZone())}). </>}
        Rechecks every 30 seconds. Also available as <a href="/v1/health">JSON</a>.
        {(failed || health?.status !== 'ok') && <> Follow local official channels; <Link href="/crisis">Crisis Mode</Link> shows what is available.</>}
      </p>

      {health && (
        <div role="region" aria-label="Feed health" tabIndex={0} style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface-1)' }}>
          <table style={{ width: '100%', minWidth: 860, borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr>{['Feed', 'State', 'Active alerts', 'HTTP', 'Latency', 'Last synced', 'Source published', 'Caching', 'Requests'].map(h => <th key={h} scope="col" style={{ ...cell, borderTop: 0 }}>{h}</th>)}</tr>
            </thead>
            <tbody>{health.feeds.map(f => <Row key={f.feed} f={f} />)}</tbody>
          </table>
        </div>
      )}
      <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 8 }}>
        These figures come from the server that answered this request, so they can differ slightly between checks.
      </p>

      <DevicePanel />
    </div>
  );
}

function DevicePanel() {
  const online = useOnlineStatus();
  const [saved, setSaved] = useState<{ count: number; at: string } | null>(null);
  const [location, setLocation] = useState(false);
  const [offline, setOffline] = useState('Checking…');
  const [msg, setMsg] = useState('');

  const refresh = useCallback(async () => {
    const s = await loadSavedAlerts().catch(() => null);
    setSaved(s?.alerts.length ? { count: s.alerts.length, at: s.savedAt } : null);
    setLocation(!!(await loadLocation().catch(() => null)));
    if (!('serviceWorker' in navigator)) setOffline('Not supported by this browser.');
    else setOffline((await navigator.serviceWorker.getRegistration()) ? 'Turned on: visited pages open without internet.' : 'Not active yet.');
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- read device storage on mount
  useEffect(() => { refresh(); }, [refresh]);

  return (
    <section aria-labelledby="dev-h" style={{ marginTop: 28 }}>
      <h2 id="dev-h" style={{ fontSize: '1.1rem', marginBottom: 8 }}>This device</h2>
      <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
        <div><dt style={{ fontWeight: 700 }}>Connection</dt><dd>{online ? 'Online' : 'Offline'}</dd></div>
        <div>
          <dt style={{ fontWeight: 700 }}>Saved alerts</dt>
          <dd>
            {saved ? `${saved.count} saved, data from ${relativeAge(saved.at)}` : 'None'}
            {saved && <div><button type="button" className="ga-btn ga-btn-ghost ga-btn-sm" onClick={async () => { await deleteSavedAlerts(); setMsg('Saved alerts deleted.'); refresh(); }}>Delete saved alerts</button></div>}
          </dd>
        </div>
        <div><dt style={{ fontWeight: 700 }}>Offline pages</dt><dd>{offline}</dd></div>
        <div>
          <dt style={{ fontWeight: 700 }}>Location</dt>
          <dd>
            {location ? 'Stored on this device, to about 1 km' : 'Not stored'}
            {location && <div><button type="button" className="ga-btn ga-btn-ghost ga-btn-sm" onClick={async () => { await forgetLocation(); setMsg('Location removed.'); refresh(); }}>Forget my location</button></div>}
          </dd>
        </div>
      </dl>
      <p role="status" style={{ fontSize: '0.85rem', marginTop: 8 }}>{msg}</p>
    </section>
  );
}
