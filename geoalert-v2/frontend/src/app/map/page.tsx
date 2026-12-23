'use client';

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { AlertFeatureCollection, Alert, MinimalAlert, Severity } from '@/types';
import { calculateFreshness } from '@/types';
import { AlertDetailsPanel } from '@/components/AlertDetailsPanel';
import { saveOfflinePackage, getSetting } from '@/lib/offline-db';
import { hasRealLocation, placeMatcher } from '@/lib/geo';
import { fetchQuakes, inIndiaRegion } from '@/lib/quakes';
import { fetchAlerts, describeFetchError, timeAgo } from '@/lib/api';
import { fetchWorldEvents } from '@/lib/eonet';
import { OfflineIndicator } from '@/components/OfflineIndicator';

const MapView = dynamic(() => import('@/components/MapView').then(m => m.MapView), {
  ssr: false,
  loading: () => (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100%', background:'var(--bg)', flexDirection:'column', gap:12 }}>
      <span className="ga-spinner" style={{ width:36, height:36, borderWidth:3 }} />
      <span style={{ color:'var(--text-muted)', fontSize:'0.875rem' }}>Loading map…</span>
    </div>
  ),
});

const EMPTY: AlertFeatureCollection = { type:'FeatureCollection', features:[] };
const SEV_ORDER: Severity[] = ['extreme','severe','moderate','minor'];
const SEV_LABEL: Record<Severity, string> = { extreme:'Extreme', severe:'Severe', moderate:'Moderate', minor:'Minor' };
const SEV_DOT: Record<Severity, string> = {
  extreme:'var(--sev-extreme)', severe:'var(--sev-severe)', moderate:'var(--sev-moderate)', minor:'var(--sev-minor)',
};

function alertsToGeoJSON(alerts: Alert[]): AlertFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: alerts
      .filter(a => a.geometry && (a.geometry as { type?: string }).type && hasRealLocation(a.geometry))
      .map(a => ({
        type: 'Feature' as const,
        geometry: a.geometry,
        properties: { alertId: a.id, severity: a.origin === 'world' ? 'world' : a.severity, event: a.event, headline: a.headline, source: a.source?.classification ?? 'community', isStale: a.metadata?.isStale ?? false },
      })),
  };
}

/** Rebuild displayable alerts from the offline package (no geometry, so list-only). */
function minimalToAlert(m: MinimalAlert): Alert {
  return {
    id: m.id, externalId: m.id, sourceId: '', severity: m.severity, event: m.event,
    headline: m.headline, description: '', instruction: m.instruction,
    source: { classification: m.source, displayName: m.source === 'official' ? 'Official source' : 'Community source', url: '',
      verificationDetails: { httpsVerified: false, domainReputation: 'low', listedInOfficialRegistry: false } },
    geometry: undefined as unknown as GeoJSON.Geometry,
    effective: m.effective, expires: m.expires, areas: m.areas,
    metadata: { isStale: m.isStale, ageMinutes: 0, verificationLevel: 'unverified', ingestedAt: m.effective },
  };
}

const svg = { fill:'none', stroke:'currentColor', strokeLinecap:'round', strokeLinejoin:'round', 'aria-hidden':true } as const;
const PinIcon = () => null;
const ClockIcon = () => null;
const SearchIcon = () => null;
const BellIcon = () => null;
const RefreshIcon = (_: { spin?: boolean }) => null; // eslint-disable-line @typescript-eslint/no-unused-vars
const ListIcon = () => null;
const MapIcon = () => null;

export default function MapPage() {
  const [usAlerts, setAllAlerts] = useState<Alert[]>([]);
  const [worldEvents, setWorldEvents] = useState<Alert[]>([]);
  const [worldState, setWorldState] = useState<'loading' | 'ok' | 'error'>('loading');
  // India first: that is where most of our users are. "World" shows everything, "United States" the NWS warnings.
  const [region, setRegion] = useState<'india' | 'world' | 'us'>('india');
  const layer = (region === 'us' ? 'alerts' : 'both') as 'alerts' | 'world' | 'both'; // 'world' (events only) is no longer a user choice // India and World both combine official alerts with NASA/USGS events; India is then cut to its region
  const [replay, setReplay] = useState<{ start: number; end: number; t: number; playing: boolean } | null>(null);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [severityFilter, setSeverityFilter] = useState<Severity | 'all'>('all');
  const [usLoading, setLoading] = useState(true);
  const loading = region === 'us' ? usLoading : usLoading && worldState === 'loading'; // India/World views must not wait on the US alert service
  const [refreshing, setRefreshing] = useState(false);
  const [lastFetch, setLastFetch] = useState<Date | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [cachedFrom, setCachedFrom] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [offlineDownloaded, setOfflineDownloaded] = useState(false);
  const [downloadingOffline, setDownloadingOffline] = useState(false);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [announce, setAnnounce] = useState('');
  const hasLiveData = useRef(false);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const alerts = await fetchAlerts(1000);
      hasLiveData.current = true;
      setAllAlerts(alerts);
      setLastFetch(new Date());
      setFetchError(null);
      setCachedFrom(null);
      if (manual) setAnnounce(`Updated. ${alerts.length} active alert${alerts.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setFetchError(describeFetchError(err));
      // Offline resilience: fall back to the last package the user saved.
      if (!hasLiveData.current) {
        try {
          const rec = await getSetting('offline_package') as { value?: { alerts?: MinimalAlert[]; downloadedAt?: string } } | undefined;
          const pkg = rec?.value;
          if (pkg?.alerts?.length) {
            setAllAlerts(pkg.alerts.map(minimalToAlert));
            setCachedFrom(pkg.downloadedAt ?? null);
          }
        } catch { /* IndexedDB unavailable */ }
      }
      if (manual) setAnnounce('Could not update alerts.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(); // eslint-disable-line react-hooks/set-state-in-effect -- fetch on mount
    const iv = setInterval(() => load(), 2 * 60 * 1000);
    return () => clearInterval(iv);
  }, [load]);

  const baseAlerts = useMemo(() => layer === 'alerts' ? usAlerts : layer === 'world' ? worldEvents : [...usAlerts, ...worldEvents], [layer, usAlerts, worldEvents]);
  const allAlerts = useMemo(() => {
    let l = region === 'india' ? baseAlerts.filter(a => inIndiaRegion(a.geometry)) : baseAlerts;
    if (replay) l = l.filter(a => { const t = +new Date(a.effective); return t >= replay.start && t <= replay.t; });
    return l;
  }, [baseAlerts, region, replay]);

  // Replay: step through the past 7 days and watch events appear.
  useEffect(() => {
    if (!replay?.playing) return;
    const iv = setInterval(() => setReplay(r => {
      if (!r || !r.playing) return r;
      const t = Math.min(r.end, r.t + (r.end - r.start) / 120);
      return { ...r, t, playing: t < r.end };
    }), 100);
    return () => clearInterval(iv);
  }, [replay?.playing]);
  const startReplay = () => { const end = Date.now(); setReplay({ start: end - 7 * 864e5, end, t: end - 7 * 864e5, playing: true }); setSelectedId(undefined); };
  useEffect(() => {
    let alive = true;
    const run = () => Promise.allSettled([fetchWorldEvents(), fetchQuakes()]).then(([ev, qk]) => {
      if (!alive) return;
      const merged = [...(ev.status === 'fulfilled' ? ev.value : []), ...(qk.status === 'fulfilled' ? qk.value : [])];
      if (merged.length) { setWorldEvents(merged); setWorldState('ok'); }
      else setWorldState(prev => (prev === 'ok' ? 'ok' : 'error'));
    });
    run();
    const iv = setInterval(run, 10 * 60 * 1000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  // Deep links from the home page: /map?q=wildfire&layer=world
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get('q'); const l = sp.get('layer'); const r = sp.get('region');
    let saved: string | null = null; try { saved = localStorage.getItem('ga-region'); } catch { /* ignore */ }
    if (q) setSearchQuery(q); // eslint-disable-line react-hooks/set-state-in-effect -- one-time read of the URL
    if (r === 'india' || r === 'world' || r === 'us') setRegion(r);
    else if (l === 'alerts') setRegion('us');
    else if (l === 'world' || l === 'both' || q) setRegion('world'); // a search from elsewhere should not be hidden by the India filter
    else if (saved === 'india' || saved === 'world' || saved === 'us') setRegion(saved);
  }, []);


  const alertsById = useMemo(() => new Map(allAlerts.map(a => [String(a.id), a])), [allAlerts]);
  const geoAlerts = useMemo(() => (allAlerts.length ? alertsToGeoJSON(allAlerts) : EMPTY), [allAlerts]);
  const selectedAlert = selectedId ? alertsById.get(selectedId) ?? null : null;

  const q = searchQuery.trim().toLowerCase();
  const matchQ = useMemo(() => placeMatcher(q), [q]);
  const filteredAlerts = useMemo(() => allAlerts
    .filter(a => severityFilter === 'all' || a.severity === severityFilter)
    .filter(a => matchQ(`${a.event} ${a.category ?? ''} ${a.headline ?? ''} ${(a.areas ?? []).join(', ')}`.toLowerCase()))
    .sort((a, b) => (a.origin === 'world' && b.origin === 'world')
      ? +new Date(b.effective) - +new Date(a.effective)
      : SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity)),
  [allAlerts, severityFilter, matchQ]);

  const countBySeverity = useMemo(() => allAlerts.filter(a => a.origin !== 'world').reduce<Record<string, number>>((acc, a) => {
    acc[a.severity] = (acc[a.severity] || 0) + 1; return acc;
  }, {}), [allAlerts]);
  const extremeCount = countBySeverity.extreme ?? 0;

  const handleSelect = useCallback((id: string) => setSelectedId(id), []);
  const handleClose = useCallback(() => setSelectedId(undefined), []);

  const handleDownload = useCallback(async () => {
    setDownloadingOffline(true);
    try {
      const mini: MinimalAlert[] = usAlerts.map(a => ({
        id: String(a.id), severity: a.severity, event: a.event, headline: a.headline,
        instruction: a.instruction || '', source: a.source?.classification ?? 'community',
        areas: a.areas || [], effective: a.effective as string, expires: a.expires as string,
        isStale: a.metadata?.isStale ?? false,
      }));
      await saveOfflinePackage(mini);
      setOfflineDownloaded(true);
      setAnnounce(`Saved ${mini.length} alerts for offline use.`);
      setTimeout(() => setOfflineDownloaded(false), 3000);
    } catch (e) {
      console.error('[GeoAlert] Offline save failed:', e);
      setAnnounce('Could not save alerts for offline use.');
    } finally { setDownloadingOffline(false); }
  }, [usAlerts]);

  const statusChip = extremeCount > 0 ? (
    <span className="ga-badge ga-badge-extreme" style={{ border:'1px solid var(--sev-extreme)', padding:'3px 10px' }}>
      <span aria-hidden="true" style={{ width:6, height:6, borderRadius:'50%', background:'var(--sev-extreme)', animation:'pulse-dot 1.5s ease infinite' }} />
      {extremeCount} extreme · {allAlerts.length} {layer === 'world' ? 'events' : 'alerts'}
    </span>
  ) : (
    <span className="ga-badge ga-badge-minor" style={{ border:'1px solid var(--sev-minor)', padding:'3px 10px' }}>
      <span aria-hidden="true" style={{ width:6, height:6, borderRadius:'50%', background:'var(--sev-minor)' }} />
      {loading ? 'Loading…' : allAlerts.length === 0 ? 'Nothing to show' : `${allAlerts.length} ${layer === 'world' ? 'event' : layer === 'both' ? 'item' : 'alert'}${allAlerts.length !== 1 ? 's' : ''}`}
    </span>
  );

  return (
    <div className="ga-map-shell">
      <div className="sr-only" role="status" aria-live="polite">{announce}</div>

      {/* Mobile: switch between list and map */}
      <div className="ga-map-tabs" role="tablist" aria-label="Alerts view">
        <button role="tab" aria-selected={view === 'list'} onClick={() => setView('list')}><ListIcon />List ({filteredAlerts.length})</button>
        <button role="tab" aria-selected={view === 'map'} onClick={() => setView('map')}><MapIcon />Map</button>
      </div>

      <div className="ga-map-body" data-view={view}>
        {/* ── Sidebar ── */}
        <section className="ga-map-sidebar" aria-label="Active alerts">
          <div style={{ padding:'16px 16px 0', flexShrink:0 }}>
            <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:8, marginBottom:12 }}>
              <div>
                <h1 style={{ fontSize:'1.2rem', fontWeight:800, marginBottom:6 }}>Explore the map</h1>
                {statusChip}
                {lastFetch && (
                  <div style={{ fontSize:'0.72rem', color:'var(--text-muted)', marginTop:6, display:'flex', alignItems:'center', gap:4 }}>
                    <ClockIcon /> Updated {lastFetch.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })} · auto-refreshes every 2 min
                  </div>
                )}
              </div>
              <div style={{ display:'flex', gap:6 }}>
                <button onClick={() => load(true)} disabled={refreshing} className="ga-btn ga-btn-ghost ga-btn-sm" title="Check for new alerts now">
                  {refreshing ? 'Refreshing…' : 'Refresh'}
                </button>
                <button onClick={handleDownload} disabled={downloadingOffline || usAlerts.length === 0 || !!cachedFrom} className="ga-btn ga-btn-ghost ga-btn-sm" title="Keep these alerts readable without internet">
                  {downloadingOffline ? 'Saving…' : offlineDownloaded ? 'Saved' : 'Save offline'}
                </button>
              </div>
            </div>

            <div className="ga-seg" role="group" aria-label="What to show" style={{ marginBottom:10 }}>
              {([['india', 'India'], ['world', 'World'], ['us', 'United States']] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={region === k} onClick={() => { setRegion(k); setReplay(null); try { localStorage.setItem('ga-region', k); } catch { /* ignore */ } }}>{label}</button>
              ))}
            </div>
            {region === 'india' && (
              <p style={{ fontSize:'0.78rem', color:'var(--text-secondary)', marginBottom:10, lineHeight:1.55 }}>
                Official warnings from NDMA Sachet (IMD and state disaster authorities), plus earthquakes (USGS) and natural events (NASA) in and around India.
                {usAlerts.length === 0 && !usLoading && <> Official warnings could not be loaded right now — see <a href="https://sachet.ndma.gov.in/" target="_blank" rel="noopener noreferrer">sachet.ndma.gov.in<span className="sr-only"> (opens in a new tab)</span></a>.</>}
              </p>
            )}
            {region === 'world' && worldState === 'error' && <p style={{ fontSize:'0.78rem', color:'var(--sev-moderate-text)', marginBottom:10 }}>NASA and USGS data could not be loaded right now.</p>}

            <div style={{ position:'relative', marginBottom:10 }}>
              <label htmlFor="alert-search" className="sr-only">Search alerts or areas</label>
              <span style={{ position:'absolute', left:11, top:'50%', transform:'translateY(-50%)', color:'var(--text-muted)', display:'flex', pointerEvents:'none' }}><SearchIcon /></span>
              <input
                id="alert-search" type="search" autoComplete="off"
                placeholder="Search by event or place…"
                value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                style={{
                  width:'100%', height:40, padding:'0 34px 0 12px',
                  background:'var(--surface-2)', border:'1px solid var(--border)',
                  borderRadius:'var(--radius-sm)', fontSize:'0.9rem', color:'var(--text-primary)',
                }}
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} aria-label="Clear search"
                  style={{ position:'absolute', right:6, top:'50%', transform:'translateY(-50%)', background:'none', border:'none', cursor:'pointer', color:'var(--text-muted)', width:28, height:28, minHeight:'unset', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" strokeWidth="2.5" {...svg}><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              )}
            </div>

            <div role="group" aria-label="Filter by severity" style={{ display:'flex', gap:6, marginBottom:12, flexWrap:'wrap' }}>
              {layer !== 'world' && (['all', ...SEV_ORDER] as const).map(sev => (
                <button key={sev} onClick={() => setSeverityFilter(sev)}
                  className={`ga-filter-pill${severityFilter === sev ? ' active' : ''}`} aria-pressed={severityFilter === sev}>
                  {sev !== 'all' && <span aria-hidden="true" style={{ width:7, height:7, borderRadius:'50%', background:SEV_DOT[sev], flexShrink:0 }} />}
                  {sev === 'all' ? `All (${allAlerts.length})` : `${SEV_LABEL[sev]}${countBySeverity[sev] ? ` (${countBySeverity[sev]})` : ''}`}
                </button>
              ))}
            </div>
            <div style={{ height:1, background:'var(--border)', margin:'0 -16px 10px' }} />
          </div>

          {cachedFrom && (
            <div role="status" style={{ margin:'0 12px 10px', padding:'10px 12px', background:'var(--sev-moderate-bg)', color:'var(--sev-moderate-text)', borderRadius:'var(--radius-sm)', fontSize:'0.8rem', border:'1px solid var(--sev-moderate)', lineHeight:1.5 }}>
              <strong style={{ display:'block' }}>Showing saved alerts</strong>
              Downloaded {timeAgo(cachedFrom)}. They may be out of date — the map is unavailable offline.
            </div>
          )}
          {fetchError && layer !== 'world' && (
            <div role="alert" style={{ margin:'0 12px 10px', padding:'10px 12px', background:'var(--sev-extreme-bg)', color:'var(--sev-extreme-text)', borderRadius:'var(--radius-sm)', fontSize:'0.8rem', border:'1px solid var(--sev-extreme)', lineHeight:1.5 }}>
              <strong style={{ display:'block', marginBottom:2 }}>Live data unavailable</strong>
              {fetchError}
              <div style={{ display:'flex', gap:8, marginTop:8, flexWrap:'wrap' }}>
                <button onClick={() => load(true)} className="ga-btn ga-btn-sm ga-btn-ghost" style={{ background:'var(--surface-1)' }}>Try again</button>
                <Link href="/crisis" className="ga-btn ga-btn-sm ga-btn-danger">Open Crisis Mode</Link>
              </div>
            </div>
          )}

          <div style={{ flex:1, overflowY:'auto', padding:'0 12px 16px' }}>
            {loading ? (
              <div aria-busy="true" aria-label="Loading alerts" style={{ display:'flex', flexDirection:'column', gap:8, padding:'8px 0' }}>
                {[1,2,3,4].map(i => <div key={i} className="ga-skeleton" style={{ height:84 }} />)}
              </div>
            ) : filteredAlerts.length === 0 ? (
              <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'40px 16px', textAlign:'center' }}>
                <div style={{ color:'var(--text-subtle)', marginBottom:14, opacity:.7 }}><BellIcon /></div>
                <p style={{ fontWeight:700, marginBottom:6 }}>
                  {q ? 'No matching alerts' : allAlerts.length === 0 ? (region !== 'us' ? (worldState === 'error' ? 'Could not load events' : region === 'india' ? 'Nothing reported in the region' : 'Nothing to show') : fetchError ? 'Could not load alerts' : 'No active alerts right now') : `No ${severityFilter} alerts`}
                </p>
                <p style={{ fontSize:'0.82rem', color:'var(--text-muted)', lineHeight:1.6, maxWidth:260 }}>
                  {q ? 'Try a different search term.'
                    : allAlerts.length === 0 ? (region !== 'us' ? (worldState === 'error' ? 'NASA and USGS did not respond. Check your connection and try Refresh.' : 'There are no official warnings, USGS lists no earthquakes of magnitude 2.5 or more, and NASA has no open events here right now. Try World.') : fetchError ? 'Check your connection, then try again.' : 'Good news — nothing is currently reported by our sources. This page checks again every 2 minutes.')
                    : `There ${allAlerts.length === 1 ? 'is 1 alert' : `are ${allAlerts.length} alerts`} at other severities.`}
                </p>
                {(q || severityFilter !== 'all') && (
                  <button onClick={() => { setSearchQuery(''); setSeverityFilter('all'); }} className="ga-btn ga-btn-ghost ga-btn-sm" style={{ marginTop:12 }}>
                    Clear search &amp; filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <h2 className="ga-eyebrow" style={{ padding:'6px 2px 8px' }}>
                  {filteredAlerts.length} {layer === 'world' ? 'event' : 'alert'}{filteredAlerts.length !== 1 ? 's' : ''}{q ? ` matching “${searchQuery}”` : severityFilter !== 'all' ? ` · ${SEV_LABEL[severityFilter]}` : layer === 'world' ? ' · most recent first' : ' · most severe first'}
                </h2>
                <ul style={{ display:'flex', flexDirection:'column', gap:6, listStyle:'none' }}>
                  {filteredAlerts.map((alert, idx) => {
                    const id = String(alert.id);
                    const isSelected = id === selectedId;
                    const fresh = calculateFreshness(alert.effective as string);
                    const freshColor = alert.origin === 'world' ? 'var(--text-muted)' : fresh === 'fresh' ? 'var(--fresh-color)' : fresh === 'aging' ? 'var(--aging-color)' : 'var(--stale-color)';
                    return (
                      <li key={id} className="ga-alert-item-wrap">
                        <button
                          onClick={() => handleSelect(id)}
                          className={`ga-alert-item${alert.origin === 'world' ? '' : ` sev-border-${alert.severity}`}${isSelected ? ' selected' : ''} animate-fade-in`}
                          aria-pressed={isSelected}
                          aria-haspopup="dialog"
                          style={{ animationDelay:`${Math.min(idx, 10) * 25}ms`, ...(alert.origin === 'world' ? { borderLeft:'3px solid var(--accent)' } : {}) }}
                        >
                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:8, marginBottom:6 }}>
                            {alert.origin === 'world'
                              ? <span className="ga-badge" style={{ background:'var(--accent-subtle)', color:'var(--accent-text)' }}>{alert.areas?.[0] ?? 'Event'}</span>
                              : <span className={`ga-badge ga-badge-${alert.severity}`}>{alert.severity}</span>}
                            <span style={{ fontSize:'0.72rem', fontWeight:600, color:freshColor, whiteSpace:'nowrap' }}>
                              {alert.origin === 'world' ? timeAgo(alert.effective as string) : <>{timeAgo(alert.effective as string)}{fresh === 'stale' ? ' · stale' : ''}</>}
                            </span>
                          </div>
                          <div style={{ fontWeight:700, fontSize:'0.95rem', color:'var(--text-primary)', lineHeight:1.3, marginBottom:5 }}>{alert.event}</div>
                          {alert.origin !== 'world' && alert.areas?.length > 0 && (
                            <div style={{ display:'flex', alignItems:'center', gap:5, fontSize:'0.8rem', color:'var(--text-muted)' }}>
                              <PinIcon />
                              <span>{alert.areas.slice(0,2).join(', ')}{alert.areas.length > 2 ? ` +${alert.areas.length - 2}` : ''}</span>
                            </div>
                          )}
                          {alert.source && (
                            <div style={{ fontSize:'0.72rem', color: alert.source.classification === 'official' ? 'var(--sev-minor-text)' : 'var(--text-muted)', marginTop:5, fontWeight:600 }}>
                              {alert.origin === 'world' ? (alert.category === 'earthquakes' ? 'Earthquake' : 'Natural event') : alert.source.classification === 'official' ? 'Official' : 'Community'} · <span style={{ fontWeight:400 }}>{alert.source.displayName}</span>
                            </div>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </section>

        {/* ── Map ── */}
        <div className="ga-map-canvas">
          <MapView alerts={geoAlerts} view={region === 'us' ? 'us' : region} selectedAlertId={selectedId}
            onAlertSelect={(id) => { handleSelect(id); }} offlineMode={!!cachedFrom} />
          <div className="ga-replay" role="group" aria-label="Replay the last 7 days">
            {!replay ? (
              <button type="button" className="ga-btn ga-btn-sm ga-btn-primary" onClick={startReplay} disabled={baseAlerts.length === 0}>Replay the last 7 days</button>
            ) : (
              <>
                <button type="button" className="ga-btn ga-btn-sm ga-btn-ghost" onClick={() => setReplay(r => r && (r.t >= r.end ? { ...r, t: r.start, playing: true } : { ...r, playing: !r.playing }))}>
                  {replay.playing ? 'Pause' : replay.t >= replay.end ? 'Again' : 'Play'}
                </button>
                <label className="sr-only" htmlFor="replay-t">Time</label>
                <input id="replay-t" type="range" min={replay.start} max={replay.end} step={(replay.end - replay.start) / 400} value={replay.t}
                  onChange={e => setReplay(r => r && { ...r, t: +e.target.value, playing: false })} />
                <output className="ga-replay-t">{new Date(replay.t).toLocaleDateString([], { day: 'numeric', month: 'short' })} · {allAlerts.length} shown</output>
                <button type="button" className="ga-btn ga-btn-sm ga-btn-ghost" onClick={() => setReplay(null)}>Live</button>
              </>
            )}
          </div>
          <div className="ga-nav-hide-sm" style={{
            position:'absolute', bottom:66, left:12, pointerEvents:'none',
            background:'var(--surface-overlay)', backdropFilter:'blur(8px)',
            border:'1px solid var(--border)', borderRadius:'var(--radius-sm)',
            padding:'6px 10px', fontSize:'0.72rem', color:'var(--text-muted)',
          }}>
            Select an area for details · Keyboard: focus the map, press Enter to step through alerts
          </div>
        </div>
      </div>

      {selectedAlert && <AlertDetailsPanel alert={selectedAlert} onClose={handleClose} offlineMode={!!cachedFrom} />}
      <OfflineIndicator />
    </div>
  );
}
