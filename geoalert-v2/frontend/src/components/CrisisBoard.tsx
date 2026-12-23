'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { MinimalAlert, Severity } from '@/types';
import { nearby, placeMatcher, type LatLon } from '@/lib/geo';
import { getGuidance, GUIDANCE_NOTE } from '@/lib/guidance';
import { saveOfflinePackage } from '@/lib/offline-db';
import { timeAgo } from '@/lib/api';
import { CrisisAlertCard, SEV_LABEL } from './CrisisAlertCard';

export type BoardAlert = MinimalAlert & { geo?: unknown; approx?: boolean };
const ORDER: Severity[] = ['extreme', 'severe', 'moderate', 'minor'];
const REFRESH_MS = 2 * 60 * 1000;
const PAGE = 20;

function summary(list: BoardAlert[], where?: string) {
  const lines = list.slice(0, 15).map(a => `• [${SEV_LABEL[a.severity]}] ${a.event} — ${a.areas.slice(0, 2).join(', ') || 'area not specified'}`);
  return `GeoAlert — active alerts${where ? ` ${where}` : ''} (${new Date().toLocaleString()})\n${lines.join('\n')}\nCall your local emergency number if you are in danger. ${typeof location !== 'undefined' ? location.origin : ''}/crisis`;
}

export function CrisisBoard({ alerts, total, fetchedAt }: { alerts: BoardAlert[]; total: number; fetchedAt: string }) {
  const router = useRouter();
  const [sev, setSev] = useState<Severity | null>(null);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [pos, setPos] = useState<LatLon | null>(null);
  const [locMsg, setLocMsg] = useState('');
  const [locating, setLocating] = useState(false);
  const [saved, setSaved] = useState('');
  const [copied, setCopied] = useState('');
  const [, tick] = useState(0);

  // Auto-refresh while the tab is visible; re-render labels every 30 s.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') router.refresh(); };
    const a = setInterval(refresh, REFRESH_MS);
    const b = setInterval(() => tick(n => n + 1), 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(a); clearInterval(b); document.removeEventListener('visibilitychange', refresh); };
  }, [router]);

  // Restore a previously chosen location (kept on this device only, ~1 km precision).
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- restoring device-local state on mount */
    try {
      const s = sessionStorage.getItem('geoalert-crisis-pos');
      if (s) { const p = JSON.parse(s); if (typeof p.lat === 'number' && typeof p.lon === 'number') setPos(p); }
    } catch { /* ignore */ }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const locate = useCallback(() => {
    if (!navigator.geolocation) { setLocMsg('Your browser does not support location.'); return; }
    setLocating(true); setLocMsg('');
    navigator.geolocation.getCurrentPosition(
      p => {
        const v = { lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 };
        setPos(v); setLocating(false);
        try { sessionStorage.setItem('geoalert-crisis-pos', JSON.stringify(v)); } catch { /* ignore */ }
      },
      e => { setLocating(false); setLocMsg(e.code === 1 ? 'Location permission was denied. You can still search by place name below.' : 'Could not get your location. Try the place search below.'); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60000 },
    );
  }, []);
  const forget = () => { setPos(null); try { sessionStorage.removeItem('geoalert-crisis-pos'); } catch { /* ignore */ } };

  const near = useMemo(() => {
    if (!pos) return null;
    const items = alerts.map(a => ({ ...a, geometry: a.geo }));
    return nearby(items, pos, 75);
  }, [alerts, pos]);
  const nearMap = useMemo(() => new Map((near ?? []).map(n => [n.item.id, n])), [near]);

  const counts = ORDER.reduce<Record<string, number>>((acc, s) => ({ ...acc, [s]: alerts.filter(a => a.severity === s).length }), {});
  const matchQ = useMemo(() => placeMatcher(q), [q]);
  const list = useMemo(() => {
    let l = alerts.filter(a => (!sev || a.severity === sev) && matchQ(`${a.event} ${a.headline} ${a.areas.join(', ')}`.toLowerCase()));
    if (pos) l = [...l].sort((a, b) => (nearMap.get(a.id)?.km ?? 1e9) - (nearMap.get(b.id)?.km ?? 1e9) || ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
    return l;
  }, [alerts, sev, matchQ, pos, nearMap]);

  const unlocated = alerts.filter(a => !a.geo).length;
  const inside = (near ?? []).filter(n => n.inside);
  const close = (near ?? []).filter(n => !n.inside);
  const topInside = inside.sort((a, b) => ORDER.indexOf(a.item.severity) - ORDER.indexOf(b.item.severity));
  const guide = topInside[0] ? getGuidance(topInside[0].item.event) : null;

  const save = async () => {
    try { await saveOfflinePackage(alerts); setSaved(`Saved ${alerts.length} alerts on this device.`); }
    catch { setSaved('Could not save on this device (storage blocked).'); }
  };
  const share = async (text: string) => {
    try {
      if (navigator.share) { await navigator.share({ title: 'GeoAlert alerts', text }); return; }
      await navigator.clipboard.writeText(text); setCopied('Copied to clipboard.'); setTimeout(() => setCopied(''), 3000);
    } catch { /* cancelled */ }
  };

  const shown = list.slice(0, limit);
  return (
    <div>
      <p role="status" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
        Updated {timeAgo(fetchedAt)} · refreshes automatically every 2 minutes ·{' '}
        <button type="button" className="ga-linkbtn" onClick={() => router.refresh()} style={{ background: 'none', border: 0, color: 'var(--accent-text, var(--accent))', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', padding: 0 }}>refresh now</button>
      </p>

      {/* Near me */}
      <section aria-labelledby="near-h" className="ga-card" style={{ padding: 16, marginBottom: 16 }}>
        <h2 id="near-h" style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 4 }}>Is anything affecting my location?</h2>
        {!pos ? (
          <>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: 10, lineHeight: 1.5 }}>
              Check alerts against where you are. Your position is rounded to about 1 km, stays in your browser, and is never sent to us.
            </p>
            <button type="button" className="ga-btn ga-btn-primary" onClick={locate} disabled={locating}>{locating ? 'Locating…' : 'Use my location'}</button>
            {locMsg && <p role="status" style={{ marginTop: 8, fontSize: '0.85rem', color: 'var(--text-muted)' }}>{locMsg}</p>}
          </>
        ) : (
          <>
            {topInside.length > 0 ? (
              <div role="alert" style={{ padding: '12px 14px', borderRadius: 'var(--radius-md)', background: 'var(--sev-extreme-bg)', color: 'var(--sev-extreme-text)', border: '1px solid var(--sev-extreme)', marginBottom: 10 }}>
                <strong>You appear to be inside {topInside.length} active alert area{topInside.length > 1 ? 's' : ''}:</strong>
                <ul style={{ margin: '6px 0 0 18px', listStyle: 'disc' }}>
                  {topInside.slice(0, 5).map(n => <li key={n.item.id}>{n.item.event} ({SEV_LABEL[n.item.severity]}){(n.item as BoardAlert).approx ? ' — general area' : ''}</li>)}
                </ul>
              </div>
            ) : close.length > 0 ? (
              <p role="status" style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--sev-moderate-bg)', color: 'var(--sev-moderate-text)', border: '1px solid var(--sev-moderate)', marginBottom: 10 }}>
                No alert covers your location, but {close.length} {close.length > 1 ? 'are' : 'is'} within 75 km (closest: {close[0].item.event}, about {Math.round(close[0].km)} km).
              </p>
            ) : (
              <p role="status" style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--sev-minor-bg)', color: 'var(--sev-minor-text)', border: '1px solid var(--sev-minor)', marginBottom: 10 }}>
                No alert with a mapped area covers or sits within 75 km of your location (checked {alerts.length - unlocated} mapped alert{alerts.length - unlocated === 1 ? '' : 's'}{total > alerts.length ? ` of ${total}` : ''}). {unlocated > 0 ? `${unlocated} other alert${unlocated === 1 ? ' has' : 's have'} no mapped area — search your county or town in the box below. ` : ''}This only reflects the sources we follow, so stay aware of local official channels.
              </p>
            )}
            {guide && (
              <div style={{ marginBottom: 10 }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 800 }}>Safety guidance: {guide.title}</h3>
                <ul style={{ margin: '6px 0 6px 18px', listStyle: 'disc', lineHeight: 1.55, fontSize: '0.92rem' }}>{guide.steps.map(s => <li key={s}>{s}</li>)}</ul>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{GUIDANCE_NOTE}</p>
              </div>
            )}
            <button type="button" className="ga-btn ga-btn-ghost ga-btn-sm" onClick={forget}>Forget my location</button>
          </>
        )}
      </section>

      {/* Filters */}
      <div className="ga-no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <label className="sr-only" htmlFor="crisis-q">Filter alerts by place or event</label>
        <input id="crisis-q" type="search" value={q} onChange={e => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Filter by place or event, e.g. Texas, flood"
          style={{ flex: '1 1 240px', minHeight: 44, padding: '0 14px', borderRadius: 'var(--radius-full)', border: '1px solid var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)', font: 'inherit' }} />
      </div>
      {alerts.length > 0 && (
        <div role="group" aria-label="Filter by severity" className="ga-no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          <button type="button" className={`ga-filter-pill${!sev ? ' active' : ''}`} aria-pressed={!sev} onClick={() => { setSev(null); setLimit(PAGE); }}>All ({alerts.length})</button>
          {ORDER.filter(s => counts[s] > 0).map(s => (
            <button key={s} type="button" className={`ga-filter-pill${sev === s ? ' active' : ''}`} aria-pressed={sev === s} onClick={() => { setSev(s); setLimit(PAGE); }}>
              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: `var(--sev-${s})` }} />{SEV_LABEL[s]} ({counts[s]})
            </button>
          ))}
        </div>
      )}

      <p aria-live="polite" style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 10 }}>
        Showing {Math.min(shown.length, list.length)} of {list.length}{pos ? ' · closest first' : ' · most severe first'}
      </p>

      {list.length === 0 ? (
        <div className="ga-card" style={{ padding: '32px 22px', textAlign: 'center' }}>
          <p style={{ fontWeight: 800, marginBottom: 6 }}>{alerts.length === 0 ? 'No active alerts reported' : 'Nothing matches that filter'}</p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
            {alerts.length === 0 ? 'Our sources list nothing right now. Conditions change quickly — this page refreshes by itself.' : 'Try a different word or clear the filters.'}
          </p>
          {alerts.length > 0 && <button type="button" className="ga-btn ga-btn-ghost" style={{ marginTop: 12 }} onClick={() => { setQ(''); setSev(null); }}>Clear filters</button>}
        </div>
      ) : (
        <ol aria-label="Emergency alerts" style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {shown.map(a => {
            const n = nearMap.get(a.id);
            const g = !a.instruction ? getGuidance(a.event) : null;
            return (
              <li key={a.id}>
                {n && <p style={{ fontSize: '0.8rem', fontWeight: 800, margin: '0 0 4px 4px', color: n.inside ? 'var(--sev-extreme-text)' : 'var(--text-secondary)' }}>
                  {n.inside ? '● Covers your location' : `≈ ${Math.round(n.km)} km from you`}
                </p>}
                <CrisisAlertCard a={a} />
                {g && g.id !== 'general' && (
                  <details style={{ marginTop: 6, padding: '8px 14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface-1)' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem' }}>General safety tips: {g.title}</summary>
                    <ul style={{ margin: '8px 0 6px 18px', listStyle: 'disc', lineHeight: 1.55, fontSize: '0.9rem' }}>{g.steps.map(s => <li key={s}>{s}</li>)}</ul>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{GUIDANCE_NOTE}</p>
                  </details>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {list.length > shown.length && (
        <div style={{ textAlign: 'center', marginTop: 20 }} className="ga-no-print">
          <button type="button" className="ga-btn ga-btn-ghost" onClick={() => setLimit(l => l + PAGE)}>Show {Math.min(PAGE, list.length - shown.length)} more</button>
        </div>
      )}

      {/* Tools */}
      <section aria-labelledby="tools-h" className="ga-card ga-no-print" style={{ padding: 16, marginTop: 24 }}>
        <h2 id="tools-h" style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 10 }}>Take it with you</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="ga-btn ga-btn-primary" onClick={save} disabled={!alerts.length}>Save alerts on this device</button>
          <button type="button" className="ga-btn ga-btn-ghost" onClick={() => share(summary(list, sev ? `(${SEV_LABEL[sev]})` : ''))} disabled={!list.length}>Share / copy summary</button>
          <button type="button" className="ga-btn ga-btn-ghost" onClick={() => window.print()}>Print or save as PDF</button>
        </div>
        <p role="status" style={{ marginTop: 8, fontSize: '0.85rem', color: 'var(--text-muted)' }}>{saved || copied}</p>
      </section>
    </div>
  );
}
