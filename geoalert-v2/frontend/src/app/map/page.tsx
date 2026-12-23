'use client';

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { AlertFeatureCollection, Alert, MinimalAlert, Severity } from '@/types';
import { calculateFreshness } from '@/types';
import { AlertDetailsPanel } from '@/components/AlertDetailsPanel';
import { saveOfflinePackage, getSetting } from '@/lib/offline-db';
import { hasRealLocation, placeMatcher } from '@/lib/geo';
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
const PinIcon = () => <svg width="12" height="12" viewBox="0 0 24 24" strokeWidth="2" {...svg}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>;
const ClockIcon = () => <svg width="12" height="12" viewBox="0 0 24 24" strokeWidth="2" {...svg}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>;
const SearchIcon = () => <svg width="15" height="15" viewBox="0 0 24 24" strokeWidth="2" {...svg}><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>;
const BellIcon = () => <svg width="36" height="36" viewBox="0 0 24 24" strokeWidth="1.25" {...svg}><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>;
const RefreshIcon = ({ spin }: { spin?: boolean }) => <svg width="14" height="14" viewBox="0 0 24 24" strokeWidth="2" {...svg} style={spin ? { animation:'spin .8s linear infinite' } : undefined}><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/></svg>;
const DownloadIcon = () => <svg width="14" height="14" viewBox="0 0 24 24" strokeWidth="2" {...svg}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>;
const CheckIcon = () => <svg width="14" height="14" viewBox="0 0 24 24" strokeWidth="2.5" {...svg}><polyline points="20 6 9 17 4 12"/></svg>;
const ListIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="2" {...svg}><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg>;
const MapIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="2" {...svg}><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>;

export default function MapPage() {
  const [usAlerts, setAllAlerts] = useState<Alert[]>([]);
  const [worldEvents, setWorldEvents] = useState<Alert[]>([]);
  const [worldState, setWorldState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [layer, setLayer] = useState<'alerts' | 'world' | 'both'>('alerts');
  const layerChosen = useRef(false);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [severityFilter, setSeverityFilter] = useState<Severity | 'all'>('all');
  const [loading, setLoading] = useState(true);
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

  const allAlerts = useMemo(() => layer === 'alerts' ? usAlerts : layer === 'world' ? worldEvents : [...usAlerts, ...worldEvents], [layer, usAlerts, worldEvents]);
  useEffect(() => {
    let alive = true;
    const run = () => fetchWorldEvents()
      .then(ev => { if (alive) { setWorldEvents(ev); setWorldState('ok'); } })
      .catch(() => { if (alive) setWorldState(prev => (prev === 'ok' ? 'ok' : 'error')); });
    run();
    const iv = setInterval(run, 10 * 60 * 1000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  // Deep links from the home page: /map?q=wildfire&layer=world
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get('q'); const l = sp.get('layer');
    if (q) setSearchQuery(q); // eslint-disable-line react-hooks/set-state-in-effect -- one-time read of the URL
    if (l === 'world' || l === 'alerts' || l === 'both') { setLayer(l); layerChosen.current = true; }
  }, []);

  // If there are no official alerts right now, start on the world view so the page is never empty
  useEffect(() => {
    if (!loading && !layerChosen.current && usAlerts.length === 0 && worldEvents.length > 0) setLayer('world'); // eslint-disable-line react-hooks/set-state-in-effect
  }, [loading, usAlerts.length, worldEvents.length]);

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
                <button onClick={() => load(true)} disabled={refreshing} className="ga-icon-btn" aria-label="Refresh alerts" title="Refresh now">
                  <RefreshIcon spin={refreshing} />
                </button>
                <button onClick={handleDownload} disabled={downloadingOffline || usAlerts.length === 0 || !!cachedFrom} className="ga-icon-btn"
                  aria-label={offlineDownloaded ? 'Saved for offline use' : 'Save alerts for offline use'} title="Save alerts for offline use">
                  {downloadingOffline ? <span className="ga-spinner" style={{ width:14, height:14 }} /> : offlineDownloaded ? <CheckIcon /> : <DownloadIcon />}
                </button>
              </div>
            </div>

            <div className="ga-seg" role="group" aria-label="What to show" style={{ marginBottom:10 }}>
              {([['alerts', `US alerts (${usAlerts.length})`], ['world', `World events${worldState === 'ok' ? ` (${worldEvents.length})` : ''}`], ['both', 'Both']] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={layer === k} onClick={() => { layerChosen.current = true; setLayer(k); }}>{label}</button>
              ))}
            </div>
            {layer !== 'alerts' && (
              <p style={{ fontSize:'0.74rem', color:'var(--text-muted)', marginBottom:10, lineHeight:1.5 }}>
                {worldState === 'error' ? 'World events could not be loaded right now.' : 'World events come from NASA EONET: ongoing natural events, not emergency warnings.'}
              </p>
            )}

            <div style={{ position:'relative', marginBottom:10 }}>
              <label htmlFor="alert-search" className="sr-only">Search alerts or areas</label>
              <span style={{ position:'absolute', left:11, top:'50%', transform:'translateY(-50%)', color:'var(--text-muted)', display:'flex', pointerEvents:'none' }}><SearchIcon /></span>
              <input
                id="alert-search" type="search" autoComplete="off"
                placeholder="Search by event or place…"
                value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                style={{
                  width:'100%', height:40, padding:'0 34px 0 34px',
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
                  {q ? 'No matching alerts' : allAlerts.length === 0 ? (fetchError ? 'Could not load alerts' : 'No active alerts right now') : `No ${severityFilter} alerts`}
                </p>
                <p style={{ fontSize:'0.82rem', color:'var(--text-muted)', lineHeight:1.6, maxWidth:260 }}>
                  {q ? 'Try a different search term.'
                    : allAlerts.length === 0 ? (fetchError ? 'Check your connection, then try again.' : 'Good news — nothing is currently reported by our sources. This page checks again every 2 minutes.')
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
                              {alert.origin === 'world' ? `seen ${timeAgo(alert.effective as string)}` : <>{timeAgo(alert.effective as string)}{fresh === 'stale' ? ' · stale' : ''}</>}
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
                              {alert.origin === 'world' ? '🌐 World event' : alert.source.classification === 'official' ? '✓ Official' : '○ Community'} · <span style={{ fontWeight:400 }}>{alert.source.displayName}</span>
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
          <MapView alerts={geoAlerts} view={layer === 'alerts' ? 'us' : 'world'} selectedAlertId={selectedId}
            onAlertSelect={(id) => { handleSelect(id); }} offlineMode={!!cachedFrom} />
          <div className="ga-nav-hide-sm" style={{
            position:'absolute', bottom:22, left:12, pointerEvents:'none',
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
