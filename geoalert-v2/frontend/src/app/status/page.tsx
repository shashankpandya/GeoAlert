'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { API_BASE, timeAgo } from '@/lib/api';
import { getSetting, clearOfflineAlerts, putSetting } from '@/lib/offline-db';

type Level = 'ok' | 'warn' | 'down' | 'unknown';
interface Provider { source_id: string; name: string; classification: string; uptime_percentage: number; error_rate: number; last_ingested_at: string | null; status: string }
interface Dashboard { timestamp: string; providers: Provider[]; alertCountsBySeverity: Record<string, number>; systemStatus: string }
interface Check { id: string; name: string; detail: string; level: Level; ms?: number }

const LEVEL_LABEL: Record<Level, string> = { ok: 'Working', warn: 'Degraded', down: 'Down', unknown: 'Checking' };
const LEVEL_COLOR: Record<Level, string> = { ok: 'var(--sev-minor)', warn: 'var(--sev-moderate)', down: 'var(--sev-extreme)', unknown: 'var(--border-strong)' };
const SEV = ['extreme', 'severe', 'moderate', 'minor'] as const;

async function ping(url: string, ms = 7000, init?: RequestInit): Promise<{ ok: boolean; ms: number; res?: Response }> {
  const t = performance.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(ms), cache: 'no-store' });
    return { ok: res.ok, ms: Math.round(performance.now() - t), res };
  } catch { return { ok: false, ms: Math.round(performance.now() - t) }; }
}

function Dot({ level }: { level: Level }) {
  return <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: '50%', background: LEVEL_COLOR[level], flexShrink: 0, display: 'inline-block' }} />;
}

export default function StatusPage() {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [checkedAt, setCheckedAt] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    setBusy(true);
    const [health, alerts, dashboard, eonet, usgs] = await Promise.all([
      ping(`${API_BASE}/health`),
      ping(`${API_BASE}/api/alerts?limit=1`),
      ping(`${API_BASE}/api/admin/dashboard`, 9000),
      ping('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=1&format=json', 9000),
      ping('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_day.geojson', 9000),
    ]);
    let d: Dashboard | null = null;
    if (dashboard.ok && dashboard.res) { try { d = await dashboard.res.json(); } catch { d = null; } }
    setDash(d);

    const list: Check[] = [
      { id: 'api', name: 'Alert service', ms: health.ms, level: health.ok ? (health.ms > 3000 ? 'warn' : 'ok') : 'down',
        detail: health.ok ? (health.ms > 3000 ? `Responding slowly (${health.ms} ms) — it may be waking up.` : `Responding in ${health.ms} ms.`) : 'Cannot be reached. Live US alerts may be missing; official channels remain your source of truth.' },
      { id: 'data', name: 'Alert data', ms: alerts.ms, level: alerts.ok ? 'ok' : 'down',
        detail: alerts.ok ? 'Alerts load correctly.' : 'Alerts cannot be loaded right now. Saved alerts on your device still work offline.' },
      { id: 'eonet', name: 'World events (NASA EONET)', ms: eonet.ms, level: eonet.ok ? 'ok' : 'warn',
        detail: eonet.ok ? 'Global natural events are available.' : 'NASA’s event feed did not respond. The world layer on the map may be empty.' },
      { id: 'usgs', name: 'Earthquakes (USGS)', ms: usgs.ms, level: usgs.ok ? 'ok' : 'warn',
        detail: usgs.ok ? 'Earthquake data is available.' : 'The USGS feed did not respond. Earthquakes will be missing from the map.' },
    ];
    if (d) {
      const STALE_MIN = 30;
      const stale = (p: Provider) => p.classification === 'official' && (!p.last_ingested_at || Date.now() - new Date(p.last_ingested_at).getTime() > STALE_MIN * 60000);
      const bad = d.providers.filter(p => p.status !== 'active' || p.error_rate > 10 || stale(p));
      list.splice(2, 0, {
        id: 'feeds', name: 'Official alert feeds', level: d.providers.length === 0 ? 'warn' : bad.length ? 'warn' : 'ok',
        detail: d.providers.length === 0 ? 'No feeds are configured yet.' : bad.length ? `${bad.length} of ${d.providers.length} feed(s) have problems: ${bad.map(b => `${b.name}${stale(b) ? ` (no update in over ${STALE_MIN} min)` : ''}`).join('; ')}.` : `${d.providers.length} feed(s) healthy.`,
      });
    }
    setChecks(list);
    setCheckedAt(new Date().toISOString());
    setBusy(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount, then poll
    run();
    const iv = setInterval(run, 30000);
    return () => clearInterval(iv);
  }, [run]);

  const overall: Level = !checks ? 'unknown' : checks.some(c => c.level === 'down' && (c.id === 'api' || c.id === 'data')) ? 'down' : checks.some(c => c.level !== 'ok') ? 'warn' : 'ok';
  const headline = { ok: 'Everything is working', warn: 'Working, with some issues', down: 'Live alerts are unavailable', unknown: 'Checking…' }[overall];
  const total = dash ? Object.values(dash.alertCountsBySeverity).reduce((s, n) => s + n, 0) : null;

  return (
    <div style={{ padding: 'clamp(16px, 4vw, 28px) 20px 48px', maxWidth: 900, margin: '0 auto' }}>
      <header style={{ marginBottom: 20 }}>
        <h1 className="ga-page-title">System status</h1>
        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: 4 }}>Is GeoAlert working right now? Checked live from your browser.</p>
      </header>

      <section aria-labelledby="overall-h" className="st-banner" style={{ marginBottom: 28, borderLeft: `6px solid ${LEVEL_COLOR[overall]}`, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px' }}>
          <h2 id="overall-h" style={{ fontFamily: 'var(--font-serif), Georgia, serif', fontSize: '1.6rem', fontWeight: 600 }} role="status">{headline}</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>
            {checkedAt ? `Checked ${timeAgo(checkedAt)} · rechecks every 30 seconds` : 'Running checks…'}
          </p>
          {overall === 'down' && (
            <p style={{ marginTop: 8, fontSize: '0.9rem', lineHeight: 1.5 }}>
              The <Link href="/crisis">Crisis page</Link> will show alerts saved on this device. Free hosting can take up to a minute to wake up — try again shortly.
            </p>
          )}
        </div>
        <button type="button" className="ga-btn ga-btn-ghost" onClick={run} disabled={busy}>{busy ? 'Checking…' : 'Check again'}</button>
      </section>

      <section aria-labelledby="svc-h" style={{ marginBottom: 24 }}>
        <h2 id="svc-h" className="ga-eyebrow-h">Services</h2>
        <ul className="st-list">
          {(checks ?? []).map(c => (
            <li key={c.id} className="st-row" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ paddingTop: 7 }}><Dot level={c.level} /></span>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <strong>{c.name}</strong>
                  <span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{LEVEL_LABEL[c.level]}</span>
                </div>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5 }}>{c.detail}</p>
              </div>
            </li>
          ))}
          {!checks && <li className="ga-skeleton" style={{ height: 70 }} aria-hidden="true" />}
        </ul>
      </section>

      {dash && (
        <section aria-labelledby="counts-h" style={{ marginBottom: 24 }}>
          <h2 id="counts-h" className="ga-eyebrow-h">Active alerts in the system</h2>
          <div className="st-stats">
            <div className="st-stat"><div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--accent-text, var(--accent))' }}>{total}</div><div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Total</div></div>
            {SEV.map(s => (
              <div key={s} className="st-stat">
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: `var(--sev-${s})` }}>{dash.alertCountsBySeverity[s] ?? 0}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'capitalize' }}>{s}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {dash && dash.providers.length > 0 && (
        <section aria-labelledby="prov-h" style={{ marginBottom: 24 }}>
          <h2 id="prov-h" className="ga-eyebrow-h">Data sources ({dash.providers.length})</h2>
          <ul className="st-list">
            {dash.providers.map(p => (
              <li key={p.source_id} className="st-row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <strong>{p.name}</strong>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {p.classification === 'official' ? 'Official source' : 'Community source'} · last update {p.last_ingested_at ? timeAgo(p.last_ingested_at) : 'never'}
                  </div>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {p.uptime_percentage.toFixed(1)}% uptime · {p.error_rate.toFixed(1)}% errors · <strong>{p.status}</strong>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <DevicePanel />

      <p style={{ marginTop: 24, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        Service address: <code>{API_BASE}</code> · <a href={`${API_BASE}/api/docs`} target="_blank" rel="noopener noreferrer">API docs</a>
      </p>
    </div>
  );
}

function DevicePanel() {
  const [online, setOnline] = useState(true);
  const [pkg, setPkg] = useState<{ count: number; at?: string } | null>(null);
  const [sw, setSw] = useState<'ready' | 'none' | 'unsupported'>('none');
  const [loc, setLoc] = useState(false);
  const [msg, setMsg] = useState('');

  const refresh = useCallback(async () => {
    setOnline(navigator.onLine);
    try {
      const rec = await getSetting('offline_package') as { value?: { alerts?: unknown[]; downloadedAt?: string } } | undefined;
      setPkg(rec?.value?.alerts?.length ? { count: rec.value.alerts.length, at: rec.value.downloadedAt } : null);
    } catch { setPkg(null); }
    if (!('serviceWorker' in navigator)) setSw('unsupported');
    else setSw((await navigator.serviceWorker.getRegistration()) ? 'ready' : 'none');
    setLoc(!!localStorage.getItem('geoalert-location') || !!sessionStorage.getItem('geoalert-crisis-pos'));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read device state on mount
    refresh();
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [refresh]);

  const clearSaved = async () => { await clearOfflineAlerts(); await putSetting('offline_package', null); setMsg('Saved alerts removed.'); refresh(); };
  const clearLoc = () => { localStorage.removeItem('geoalert-location'); localStorage.removeItem('geoalert-location-consent'); sessionStorage.removeItem('geoalert-crisis-pos'); setMsg('Location data removed.'); refresh(); };

  return (
    <section aria-labelledby="dev-h">
      <h2 id="dev-h" className="ga-eyebrow-h">Your device</h2>
      <div>
        <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 18px', margin: '10px 0', alignItems: 'center' }}>
          <dt style={{ fontWeight: 700 }}>Connection</dt>
          <dd>{online ? 'Online' : 'Offline — showing what is saved on this device'}</dd>
          <dt style={{ fontWeight: 700 }}>Saved alerts</dt>
          <dd>
            {pkg ? `${pkg.count} saved ${pkg.at ? timeAgo(pkg.at) : ''}` : 'None. Save them from the Crisis page or the map.'}
            {pkg && <> · <button type="button" onClick={clearSaved} style={{ background: 'none', border: 0, color: 'var(--accent-text, var(--accent))', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', padding: 0 }}>Remove</button></>}
          </dd>
          <dt style={{ fontWeight: 700 }}>Offline pages</dt>
          <dd>{sw === 'ready' ? 'Enabled — recently visited pages open without internet.' : sw === 'unsupported' ? 'Not supported by this browser.' : 'Not active yet (turns on after the first visit finishes loading).'}</dd>
          <dt style={{ fontWeight: 700 }}>Your location</dt>
          <dd>
            {loc ? 'Remembered on this device only.' : 'Not stored.'}
            {loc && <> · <button type="button" onClick={clearLoc} style={{ background: 'none', border: 0, color: 'var(--accent-text, var(--accent))', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', padding: 0 }}>Remove</button></>}
          </dd>
        </dl>
        <p role="status" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', paddingBottom: 10 }}>{msg}</p>
      </div>
    </section>
  );
}
