'use client';

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { AlertDetailsPanel } from '@/components/AlertDetailsPanel';
import { SeverityMark } from '@/components/SeverityMark';
import { SourceBadge } from '@/components/SourceBadge';
import { FreshnessIndicator } from '@/components/FreshnessIndicator';
import { isProtected } from '@/config/safety-invariants';
import { fetchCapAlerts } from '@/lib/cap-client';
import { loadSavedAlerts, saveAlerts } from '@/lib/local-db';
import { placeMatcher } from '@/lib/geo';
import {
  ALL_LAYERS, LAYERS, LIVE_STEP, TIME_STEPS, atTime, hiddenProtected, inRegion, layerOf, mapOrder, parseMapState,
  stepLabel, toFeatureCollection, writeMapState, type Camera, type LayerId, type Region,
} from '@/lib/map-model';
import { absoluteTime, viewerTimeZone } from '@/lib/time-format';
import type { Authority, CapAlert, CapSeverity } from '@/types/cap-normalized';
import type { FeedHealth } from '@/types/feed-health';

const MapView = dynamic(() => import('@/components/MapView').then(m => m.MapView), {
  ssr: false,
  loading: () => (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100%', background:'var(--bg)', flexDirection:'column', gap:12 }}>
      <span className="ga-spinner" style={{ width:36, height:36, borderWidth:3 }} />
      <span style={{ color:'var(--text-muted)', fontSize:'0.875rem' }}>Loading map…</span>
    </div>
  ),
});

const SEVERITIES: CapSeverity[] = ['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown'];
const GROUPS: { authority: Authority; title: string }[] = [
  { authority: 'official', title: 'Official sources' },
  { authority: 'observational', title: 'Science observations' },
  { authority: 'community', title: 'Community reports — unverified' },
];
const PAGE = 60;
const REFRESH_MS = 2 * 60 * 1000;

const sevColor = (s: CapSeverity) => `var(--sev-${s === 'Unknown' ? 'unrated' : s.toLowerCase()}, var(--border-strong))`;
const noteStyle = { margin: '0 12px 10px', padding: '10px 12px', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', lineHeight: 1.5 } as const;
const warnStyle = { ...noteStyle, background: 'var(--sev-moderate-bg)', color: 'var(--sev-moderate-text)', border: '1px solid var(--sev-moderate)' } as const;

interface Data { region: 'india' | 'world'; alerts: CapAlert[]; feeds: FeedHealth[]; omitted: number; at: string; savedAt: string | null }

export default function MapPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [region, setRegion] = useState<Region>('india'); // India first: that is where most of our users are.
  const [layers, setLayers] = useState<LayerId[]>(ALL_LAYERS);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [ready, setReady] = useState(false); // true once the URL has been read
  const [step, setStep] = useState<number>(LIVE_STEP);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [severity, setSeverity] = useState<CapSeverity | 'all'>('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState<'idle' | 'busy' | 'done'>('idle');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [announce, setAnnounce] = useState('');
  const [tileProblem, setTileProblem] = useState(false);

  const scope = region === 'india' ? 'india' as const : 'world' as const;

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const res = await fetchCapAlerts({ region: scope });
      setData({ region: scope, alerts: res.alerts, feeds: res.feeds, omitted: res.omitted, at: res.generatedAt, savedAt: null });
      setError(false);
      if (manual) setAnnounce(`Updated. ${res.alerts.length} items.`);
    } catch {
      setError(true);
      // Offline resilience: fall back to what the person saved on this device.
      const saved = await loadSavedAlerts().catch(() => null);
      if (saved?.alerts.length) {
        setData(prev => (prev && !prev.savedAt && prev.region === scope ? prev
          : { region: scope, alerts: saved.alerts, feeds: [], omitted: 0, at: saved.savedAt, savedAt: saved.savedAt }));
      }
      if (manual) setAnnounce('Could not update alerts.');
    } finally {
      setNow(Date.now());
      setRefreshing(false);
    }
  }, [scope]);

  useEffect(() => {
    if (!ready) return;
    load(); // eslint-disable-line react-hooks/set-state-in-effect -- fetch on mount and region change
    const iv = setInterval(() => load(), REFRESH_MS);
    return () => clearInterval(iv);
  }, [load, ready]);

  // One-time read of the URL, including older deep links such as /map?q=wildfire&layer=world.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- the URL is only readable in the browser */
    const s = parseMapState(window.location.search);
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get('q'), legacy = sp.get('layer');
    let saved: string | null = null;
    try { saved = localStorage.getItem('ga-region'); } catch { /* ignore */ }
    if (q) setSearch(q);
    if (s.region) setRegion(s.region);
    else if (legacy === 'alerts') setRegion('us');
    else if (legacy || q) setRegion('world'); // a search from elsewhere should not be hidden by the India filter
    else if (saved === 'india' || saved === 'world' || saved === 'us') setRegion(saved);
    if (s.layers) setLayers(s.layers);
    setCamera(s.camera);
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    if (!ready) return;
    window.history.replaceState(null, '', writeMapState(window.location.search, { camera, layers, region }));
  }, [ready, camera, layers, region]);

  useEffect(() => {
    if (!playing) return;
    const iv = setInterval(() => setStep(s => {
      if (s >= TIME_STEPS.length - 1) { setPlaying(false); return s; }
      return s + 1;
    }), 1200);
    return () => clearInterval(iv);
  }, [playing]);

  const hours = TIME_STEPS[step];
  const inScope = useMemo(() => (data?.alerts ?? []).filter(a => inRegion(a, region)), [data, region]);
  const live = useMemo(() => atTime(inScope, 0, now), [inScope, now]);
  const timed = useMemo(() => atTime(inScope, hours, now), [inScope, hours, now]);
  const layered = useMemo(() => timed.filter(a => layers.includes(layerOf(a))), [timed, layers]);
  const matchQ = useMemo(() => placeMatcher(search.trim().toLowerCase()), [search]);
  const shown = useMemo(() => mapOrder(layered
    .filter(a => severity === 'all' || a.severity === severity)
    .filter(a => matchQ(`${a.info.event} ${a.info.headline} ${a.area.areaDesc} ${a.category} ${a.sender}`.toLowerCase()))),
  [layered, severity, matchQ]);
  const features = useMemo(() => toFeatureCollection(shown), [shown]);
  const layerCounts = useMemo(() => timed.reduce<Partial<Record<LayerId, number>>>((n, a) => ({ ...n, [layerOf(a)]: (n[layerOf(a)] ?? 0) + 1 }), {}), [timed]);
  const sevCounts = useMemo(() => layered.reduce<Partial<Record<CapSeverity, number>>>((n, a) => ({ ...n, [a.severity]: (n[a.severity] ?? 0) + 1 }), {}), [layered]);
  const protectedCount = useMemo(() => live.filter(isProtected).length, [live]);
  const hidden = useMemo(() => hiddenProtected(live, shown), [live, shown]);
  const delayed = (data?.feeds ?? []).filter(f => f.state === 'stale' || f.state === 'down');
  const selected = selectedId ? data?.alerts.find(a => a.id === selectedId) ?? null : null;
  const loading = !data && !error;

  // Protected warnings are always all rendered; paging only trims the rest.
  const visible = useMemo(() => shown.filter((a, i) => i < limit || isProtected(a)), [shown, limit]);

  const showEverything = () => { setLayers(ALL_LAYERS); setSeverity('all'); setSearch(''); setStep(LIVE_STEP); setPlaying(false); };
  const chooseRegion = (r: Region) => {
    setRegion(r); setCamera(null); setSelectedId(undefined);
    try { localStorage.setItem('ga-region', r); } catch { /* ignore */ }
  };
  const toggleLayer = (id: LayerId) => setLayers(ls => ALL_LAYERS.filter(l => (l === id ? !ls.includes(l) : ls.includes(l))));
  const handleClose = useCallback(() => setSelectedId(undefined), []);

  const handleSave = async () => {
    setSaving('busy');
    try {
      await saveAlerts(live);
      setSaving('done');
      setAnnounce(`Saved ${live.length} alerts on this device.`);
      setTimeout(() => setSaving('idle'), 3000);
    } catch {
      setSaving('idle');
      setAnnounce('Could not save alerts on this device.');
    }
  };

  const card = (a: CapAlert) => {
    const isSelected = a.id === selectedId;
    return (
      <li key={a.id} className="ga-alert-item-wrap">
        <button type="button" onClick={() => setSelectedId(a.id)} className={`ga-alert-item${isSelected ? ' selected' : ''}`}
          aria-pressed={isSelected} aria-haspopup="dialog"
          style={{ borderLeft: `${isProtected(a) ? 6 : 3}px ${a.authority === 'official' ? 'solid' : 'dashed'} ${sevColor(a.severity)}` }}>
          <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6, fontSize: '0.75rem', flexWrap: 'wrap' }}>
            <SeverityMark severity={a.severity} />
            <SourceBadge authority={a.authority} />
          </span>
          <span lang={a.info.language} style={{ display: 'block', fontWeight: 700, fontSize: '0.95rem', lineHeight: 1.3, marginBottom: 4 }}>{a.info.event}</span>
          {a.area.areaDesc && (
            <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {a.area.areaDesc.length > 90 ? `${a.area.areaDesc.slice(0, 90)}…` : a.area.areaDesc}
            </span>
          )}
          <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 5 }}>
            {a.sender} · <FreshnessIndicator sent={a.sent} expires={a.expires} stale={a.stale} />
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="ga-map-shell">
      <div className="sr-only" role="status" aria-live="polite">{announce}</div>

      {/* Mobile: switch between list and map */}
      <div className="ga-map-tabs" role="tablist" aria-label="Alerts view">
        <button role="tab" aria-selected={view === 'list'} onClick={() => setView('list')}>List ({shown.length})</button>
        <button role="tab" aria-selected={view === 'map'} onClick={() => setView('map')}>Map</button>
      </div>

      <div className="ga-map-body" data-view={view}>
        <section className="ga-map-sidebar" aria-label="Alerts">
          <div style={{ flex: 1, overflowY: 'auto' }}>
            <div style={{ padding: '14px 16px 0' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                <h1 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Explore the map</h1>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => load(true)} disabled={refreshing} className="ga-btn ga-btn-ghost ga-btn-sm">
                    {refreshing ? 'Refreshing…' : 'Refresh'}
                  </button>
                  <button type="button" onClick={handleSave} disabled={saving === 'busy' || !live.length || !!data?.savedAt} className="ga-btn ga-btn-ghost ga-btn-sm">
                    {saving === 'busy' ? 'Saving…' : saving === 'done' ? 'Saved' : 'Save offline'}
                  </button>
                </div>
              </div>

              <p style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: 2 }}>
                {loading ? 'Loading…' : `${protectedCount} priority warning${protectedCount === 1 ? '' : 's'} · ${live.length} active`}
              </p>
              {data && (
                <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                  Updated {absoluteTime(data.at, viewerTimeZone(), now)}
                </p>
              )}

              <div role="group" aria-label="Map layers" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {LAYERS.map(l => {
                  const on = layers.includes(l.id);
                  return (
                    <button key={l.id} type="button" aria-pressed={on} onClick={() => toggleLayer(l.id)} className={`ga-filter-pill${on ? ' active' : ''}`}>
                      <span aria-hidden="true">{on ? '✓ ' : ''}</span>{l.label} ({layerCounts[l.id] ?? 0})
                    </button>
                  );
                })}
              </div>

              <div className="ga-seg" role="group" aria-label="Region" style={{ marginBottom: 8 }}>
                {([['india', 'India'], ['world', 'World'], ['us', 'United States']] as const).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={region === k} onClick={() => chooseRegion(k)}>{label}</button>
                ))}
              </div>
            </div>

            {hidden > 0 && (
              <div role="alert" style={{ ...noteStyle, border: '2px solid var(--sev-extreme)', background: 'var(--sev-extreme-bg)', color: 'var(--sev-extreme-text)' }}>
                <strong>{hidden} priority official warning{hidden === 1 ? ' is' : 's are'} not shown</strong> because of your layer, time or search choices.{' '}
                <button type="button" className="ga-btn ga-btn-sm ga-btn-ghost" onClick={showEverything}>Show all</button>
              </div>
            )}
            {tileProblem && (
              <p role="status" style={warnStyle}>The map is not loading. This list still works, or <a href="/crisis">open Crisis Mode</a>.</p>
            )}
            {data?.savedAt && (
              <p role="status" style={warnStyle}><strong>Showing alerts saved on this device</strong> at {absoluteTime(data.savedAt, viewerTimeZone(), now)}. They may be out of date.</p>
            )}
            {error && (
              <div role="alert" style={{ ...noteStyle, background: 'var(--sev-extreme-bg)', color: 'var(--sev-extreme-text)', border: '1px solid var(--sev-extreme)' }}>
                <strong style={{ display: 'block' }}>Live data unavailable</strong>
                Do not assume there are no alerts. Check your local official channels, or <a href="/crisis">open Crisis Mode</a>.
              </div>
            )}
            {delayed.length > 0 && (
              <p role="status" style={warnStyle}>Delayed or unreachable: {delayed.map(f => f.name).join(', ')}. <a href="/status">Source status</a></p>
            )}
            {!!data?.omitted && <p style={{ ...noteStyle, color: 'var(--text-muted)' }}>{data.omitted} lower-priority items are not included to keep the page fast.</p>}

            <div style={{ padding: '0 16px' }}>
              <label htmlFor="alert-search" className="sr-only">Search alerts or areas</label>
              <input id="alert-search" type="search" autoComplete="off" placeholder="Search by event or place…"
                value={search} onChange={e => { setSearch(e.target.value); setLimit(PAGE); }}
                style={{ width: '100%', height: 40, padding: '0 12px', marginBottom: 8, background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: '0.9rem', color: 'var(--text-primary)' }} />
              <div role="group" aria-label="Filter by severity" style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                {(['all', ...SEVERITIES] as const).map(s => (
                  <button key={s} type="button" aria-pressed={severity === s} onClick={() => { setSeverity(s); setLimit(PAGE); }}
                    className={`ga-filter-pill${severity === s ? ' active' : ''}`}>
                    {s === 'all' ? `All (${layered.length})` : <><SeverityMark severity={s} /> ({sevCounts[s] ?? 0})</>}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ padding: '0 12px 16px' }}>
              {loading ? (
                <div aria-busy="true" aria-label="Loading alerts" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[1, 2, 3, 4].map(i => <div key={i} className="ga-skeleton" style={{ height: 84 }} />)}
                </div>
              ) : shown.length === 0 ? (
                <div style={{ padding: '32px 16px', textAlign: 'center' }}>
                  <p style={{ fontWeight: 700, marginBottom: 6 }}>{timed.length ? 'Nothing matches your choices' : error && !data ? 'Could not load alerts' : `Nothing from our sources: ${stepLabel(hours)}`}</p>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>This does not mean there is no danger. Follow your local authorities.</p>
                  <button type="button" onClick={showEverything} className="ga-btn ga-btn-ghost ga-btn-sm" style={{ marginTop: 12 }}>Reset filters</button>
                </div>
              ) : (
                <>
                  {GROUPS.map(g => {
                    const items = visible.filter(a => a.authority === g.authority);
                    if (!items.length) return null;
                    return (
                      <section key={g.authority} aria-label={g.title}>
                        <h2 className="ga-eyebrow" style={{ padding: '6px 2px 8px' }}>{g.title} ({shown.filter(a => a.authority === g.authority).length})</h2>
                        <ul style={{ display: 'flex', flexDirection: 'column', gap: 6, listStyle: 'none', marginBottom: 10 }}>{items.map(card)}</ul>
                      </section>
                    );
                  })}
                  {visible.length < shown.length && (
                    <button type="button" className="ga-btn ga-btn-ghost" style={{ width: '100%' }} onClick={() => setLimit(l => l + PAGE)}>
                      Show more ({shown.length - visible.length} left)
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </section>

        <div className="ga-map-canvas">
          <MapView alerts={features} view={region} selectedAlertId={selectedId} onAlertSelect={setSelectedId}
            offlineMode={!!data?.savedAt} onCameraChange={setCamera} onTileProblem={setTileProblem} />
          <div className="ga-replay" role="group" aria-label="Timeline: past 24 hours to expiring in the next 24 hours">
            <button type="button" className="ga-btn ga-btn-sm ga-btn-ghost" aria-pressed={playing}
              onClick={() => { if (!playing && step === TIME_STEPS.length - 1) setStep(0); setPlaying(p => !p); }}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <label className="sr-only" htmlFor="map-time">Time</label>
            <input id="map-time" type="range" min={0} max={TIME_STEPS.length - 1} step={1} value={step} aria-valuetext={stepLabel(hours)}
              onChange={e => { setStep(+e.target.value); setPlaying(false); }} />
            <output className="ga-replay-t">{stepLabel(hours)} · {shown.length} shown</output>
            <button type="button" className="ga-btn ga-btn-sm ga-btn-primary" disabled={hours === 0} onClick={() => { setStep(LIVE_STEP); setPlaying(false); }}>Live</button>
          </div>
        </div>
      </div>

      {selected && <AlertDetailsPanel alert={selected} onClose={handleClose} offlineMode={!!data?.savedAt} />}
    </div>
  );
}
