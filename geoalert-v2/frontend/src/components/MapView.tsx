'use client';

import React, { useEffect, useRef, useState, useCallback, KeyboardEvent } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as MLMap, MapMouseEvent, GeoJSONSource, ExpressionSpecification } from 'maplibre-gl';
import { REGION_BBOX, parseMapState, type Camera, type Region } from '@/lib/map-model';
import type { CapSeverity } from '@/types/cap-normalized';
import { SEVERITY_SHAPE, SeverityMark } from './SeverityMark';

interface MapViewProps {
  alerts: GeoJSON.FeatureCollection;
  selectedAlertId?: string;
  onAlertSelect: (alertId: string) => void;
  offlineMode?: boolean;
  view?: Region;
  /** Called only for a view the person moved by hand; null once geolocation has been used. */
  onCameraChange?: (camera: Camera | null) => void;
  onTileProblem?: (failing: boolean) => void;
}

const SEV_COLORS: Record<CapSeverity, string> = {
  Extreme: '#be123c', Severe: '#c2410c', Moderate: '#a16207', Minor: '#15803d', Unknown: '#475569',
};
const SEVERITIES = Object.keys(SEV_COLORS) as CapSeverity[];
const TILE_WAIT_MS = 12000;
const WORLD_VIEW = { center: [10, 22] as [number, number], zoom: 1.6 };

const bounds = (r: 'india' | 'us'): [[number, number], [number, number]] =>
  [[REGION_BBOX[r][0], REGION_BBOX[r][1]], [REGION_BBOX[r][2], REGION_BBOX[r][3]]];

/** One map icon per severity, using the same shapes as the text labels so colour is never needed. */
function severityIcon(sev: CapSeverity): ImageData | null {
  const c = document.createElement('canvas');
  c.width = c.height = 40;
  const g = c.getContext('2d');
  if (!g) return null;
  g.translate(4, 4);
  g.scale(2, 2);
  const path = new Path2D(SEVERITY_SHAPE[sev]);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2.5;
  g.stroke(path);
  g.fillStyle = SEV_COLORS[sev];
  g.fill(path);
  return g.getImageData(0, 0, 40, 40);
}

/** Bounding box [minLon,minLat,maxLon,maxLat] of any GeoJSON geometry, or null. */
function geometryBounds(geom: unknown): [number, number, number, number] | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
    } else c.forEach(walk);
  };
  walk((geom as { coordinates?: unknown })?.coordinates);
  return isFinite(minX) ? [minX, minY, maxX, maxY] : null;
}

// 256px raster tiles are fetched one level deeper than the map zoom; z11 tiles are about 20 km wide.
const LOCATE_MAX_ZOOM = 10;

export function MapView({ alerts, selectedAlertId, onAlertSelect, offlineMode = false, view = 'world', onCameraChange, onTileProblem }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<'pan' | 'keyboard-navigate'>('pan');
  const [focusIdx, setFocusIdx] = useState(0);
  const [announce, setAnnounce] = useState('');
  const features = alerts.features;
  const onSelectRef = useRef(onAlertSelect);
  useEffect(() => { onSelectRef.current = onAlertSelect; }, [onAlertSelect]);
  const viewRef = useRef(view);
  const alertsRef = useRef(alerts);
  const cameraRef = useRef(onCameraChange);
  const problemRef = useRef(onTileProblem);
  useEffect(() => { viewRef.current = view; alertsRef.current = alerts; cameraRef.current = onCameraChange; problemRef.current = onTileProblem; });
  const [tileProblem, setTileProblem] = useState(false);

  const say = useCallback((msg: string) => {
    setAnnounce('');
    setTimeout(() => setAnnounce(msg), 50);
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let m: MLMap | undefined;
    let cancelled = false;
    let located = false; // once true, the centre may reveal where the person is, so it is never reported
    const report = (failing: boolean) => { if (!cancelled) { setTileProblem(failing); problemRef.current?.(failing); } };
    let tileSeen = false;
    const slow = setTimeout(() => { if (!tileSeen) report(true); }, TILE_WAIT_MS);
    (async () => {
      const ml = await import('maplibre-gl');
      // See scripts/copy-maplibre-worker.mjs — the bundled worker URL is broken under Next.
      ml.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');
      if (cancelled || !containerRef.current) return; // unmounted (or StrictMode re-run) while loading
      const shared = parseMapState(window.location.search).camera;
      const region = viewRef.current;
      const map = new ml.Map({
        container: containerRef.current!,
        style: { version: 8, sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: 'OpenStreetMap' } }, layers: [{ id: 'osm', type: 'raster', source: 'osm' }] },
        ...(shared ? { center: [shared.lon, shared.lat] as [number, number], zoom: shared.z }
          : region === 'world' ? WORLD_VIEW
          : { bounds: bounds(region), fitBoundsOptions: { padding: 12 } }),
        keyboard: true,
        attributionControl: { compact: true },
      });
      m = map;
      mapRef.current = map;
      map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      // Geolocation only runs when the user presses the button — never automatically.
      // Tile requests reveal the area on screen to OpenStreetMap, so stop at a district-sized view.
      const geolocate = new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: false }, trackUserLocation: false, fitBoundsOptions: { maxZoom: LOCATE_MAX_ZOOM } });
      geolocate.on('geolocate', () => { located = true; cameraRef.current?.(null); });
      map.addControl(geolocate, 'top-right');
      map.on('moveend', e => {
        if (!(e as { originalEvent?: unknown }).originalEvent || located) return;
        const c = map.getCenter();
        cameraRef.current?.({ lat: c.lat, lon: c.lng, z: map.getZoom() });
      });
      map.on('error', e => { if ((e as { sourceId?: string }).sourceId === 'osm') report(true); });
      map.on('sourcedata', (e: { sourceId?: string; tile?: { state?: string } }) => {
        if (e.sourceId === 'osm' && e.tile?.state === 'loaded') { tileSeen = true; report(false); }
      });
      // 'style.load' does not wait for tiles, so alerts draw even when the tile server is unreachable.
      map.once('style.load', () => {
        for (const sev of SEVERITIES) {
          const img = severityIcon(sev);
          if (img) map.addImage(`sev-${sev}`, img, { pixelRatio: 2 });
        }
        map.addSource('alerts', { type: 'geojson', data: alertsRef.current });
        const sevColor = ['match', ['get', 'severity'], ...SEVERITIES.flatMap(k => [k, SEV_COLORS[k]]), SEV_COLORS.Unknown] as unknown as ExpressionSpecification;
        map.addLayer({ id: 'alert-fills', type: 'fill', source: 'alerts', filter: ['!=', ['geometry-type'], 'Point'],
          paint: { 'fill-color': sevColor, 'fill-opacity': 0.25 } });
        // Dashed outlines mark anything that is not from an official authority.
        map.addLayer({ id: 'alert-lines', type: 'line', source: 'alerts', filter: ['==', ['get', 'authority'], 'official'],
          paint: { 'line-color': sevColor, 'line-width': 2 } });
        map.addLayer({ id: 'alert-lines-other', type: 'line', source: 'alerts', filter: ['!=', ['get', 'authority'], 'official'],
          paint: { 'line-color': sevColor, 'line-width': 2, 'line-dasharray': [2, 2] } });
        map.addLayer({ id: 'alert-points', type: 'symbol', source: 'alerts', filter: ['==', ['geometry-type'], 'Point'],
          layout: { 'icon-image': ['concat', 'sev-', ['get', 'severity']], 'icon-allow-overlap': true } });
        for (const id of ['alert-points', 'alert-fills']) {
          map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
          map.on('click', id, (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
            const pid = e.features?.[0]?.properties?.alertId;
            if (pid) onSelectRef.current(pid);
          });
        }
        setLoaded(true);
      });
    })().catch(() => report(true)); // no WebGL, or the map code could not be downloaded
    return () => { cancelled = true; clearTimeout(slow); m?.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    if (mapRef.current && loaded) {
      const src = mapRef.current.getSource('alerts') as GeoJSONSource | undefined;
      if (src) src.setData(alerts);
    }
  }, [alerts, loaded]);

  // Fly to the US or the world when the active layer changes
  const framed = useRef<Region | null>(null);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !loaded) return;
    if (framed.current === null || framed.current === view) { framed.current = view; return; } // already framed
    framed.current = view;
    if (view === 'world') m.flyTo({ ...WORLD_VIEW, duration: 1200 });
    else m.fitBounds(bounds(view), { padding: 12, duration: 1200 });
  }, [view, loaded]);

  // The map is hidden on mobile while the list tab is active — resize when it becomes visible again.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => mapRef.current?.resize());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const m = mapRef.current;
    if (!m || !loaded || !selectedAlertId) return;
    const f = features.find(x => x.properties?.alertId === selectedAlertId);
    const b = f && geometryBounds(f.geometry);
    if (!b) return;
    const [x0, y0, x1, y1] = b;
    if (x0 === x1 && y0 === y1) m.flyTo({ center: [x0, y0], zoom: Math.max(m.getZoom(), 9) });
    else m.fitBounds([[x0, y0], [x1, y1]], { padding: 60, maxZoom: 10, duration: 700 });
  }, [selectedAlertId, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleKey = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    const m = mapRef.current;
    if (!m) return;
    // The focused canvas has MapLibre's own keyboard handler; act only when the wrapper itself has focus.
    const own = e.target === e.currentTarget;
    const by = { originalEvent: e.nativeEvent };
    const pan: Record<string, [number, number]> = { ArrowLeft: [-50, 0], ArrowRight: [50, 0], ArrowUp: [0, -50], ArrowDown: [0, 50] };
    if (own && pan[e.key]) { e.preventDefault(); m.panBy(pan[e.key], {}, by); }
    else if (own && (e.key === '+' || e.key === '=')) { e.preventDefault(); m.zoomIn({}, by); }
    else if (own && e.key === '-') { e.preventDefault(); m.zoomOut({}, by); }
    else if ((e.key === 'Enter' || e.key === ' ') && mode === 'pan' && features.length > 0) {
      // Opt in to stepping through alerts; until then Tab moves focus past the map as normal.
      e.preventDefault(); setMode('keyboard-navigate');
      say(`Alert navigation on. ${features.length} alerts. Press Tab for next, Shift+Tab for previous, Escape to exit.`);
    }
    else if (e.key === 'Tab' && mode === 'keyboard-navigate' && features.length > 0) {
      e.preventDefault();
      const next = e.shiftKey ? (focusIdx-1+features.length)%features.length : (focusIdx+1)%features.length;
      setFocusIdx(next);
      const f = features[next];
      if (f.properties?.alertId) { onAlertSelect(f.properties.alertId); say(`Alert ${next+1} of ${features.length}: ${f.properties.event ?? 'Alert'}, ${f.properties.severity ?? ''}`); }
    } else if (e.key === 'Escape' && mode === 'keyboard-navigate') { setMode('pan'); say('Alert navigation off'); }
  }, [features, focusIdx, mode, onAlertSelect, say]);

  return (
    <div style={{ position:'relative',width:'100%',height:'100%' }}>
      <div role='status' aria-live='polite' aria-atomic='true'
           style={{ position:'absolute',width:1,height:1,overflow:'hidden',clip:'rect(0,0,0,0)' }}>
        {announce}
      </div>
      {mode === 'keyboard-navigate' && (
        <div role='status' style={{ position:'absolute',top:8,left:'50%',transform:'translateX(-50%)',background:'var(--accent)',color:'#fff',padding:'6px 14px',borderRadius:'var(--radius-sm)',fontSize:'0.78rem',fontWeight:600,zIndex:10,pointerEvents:'none' }}>
          Alert navigation — Tab: next · Shift+Tab: previous · Esc: exit
        </div>
      )}
      {offlineMode && (
        <div role='status' style={{ position:'absolute',bottom:8,left:8,background:'#92400e',color:'#fff',padding:'6px 12px',borderRadius:'var(--radius-sm)',fontSize:'0.78rem',fontWeight:600,zIndex:10 }}>
          Offline - cached data
        </div>
      )}
      {tileProblem && (
        <div role='alert' style={{ position:'absolute',top:8,left:8,right:56,zIndex:10,padding:'10px 12px',background:'var(--surface-1)',color:'var(--text-primary)',border:'2px solid var(--sev-moderate)',borderRadius:'var(--radius-sm)',fontSize:'0.82rem',lineHeight:1.5 }}>
          <strong>The map is not loading.</strong> The alert list still works, or <a href='/crisis'>open Crisis Mode</a> for a text-only page.
        </div>
      )}
      <div aria-label='Severity shapes' role='group' style={{ position:'absolute',top:tileProblem?96:8,left:8,zIndex:5,display:'flex',flexWrap:'wrap',gap:10,maxWidth:'70%',padding:'5px 8px',background:'var(--surface-1)',border:'1px solid var(--border)',borderRadius:'var(--radius-sm)',fontSize:'0.72rem' }}>
        {SEVERITIES.map(k => <SeverityMark key={k} severity={k} />)}
      </div>
      <ul role='listbox' aria-label='Alerts on map'
          style={{ position:'absolute',width:1,height:1,overflow:'hidden',clip:'rect(0,0,0,0)' }}>
        {features.map((f, i) => (
          <li key={f.properties?.alertId ?? i} role='option'
              aria-selected={f.properties?.alertId === selectedAlertId}
              id={`ma-${f.properties?.alertId}`}>
            {f.properties?.event ?? 'Alert'} - {f.properties?.severity ?? ''}
          </li>
        ))}
      </ul>
      <div ref={containerRef} role='application'
           aria-label='Interactive alert map. Arrow keys pan, plus and minus zoom, Enter to step through alerts. Tab leaves the map.'
           tabIndex={0} onKeyDown={handleKey}
           aria-activedescendant={
             mode === 'keyboard-navigate' && features[focusIdx]
               ? `ma-${features[focusIdx].properties?.alertId}`
               : undefined
           }
           style={{ width:'100%',height:'100%',outline:'none' }}
      />
    </div>
  );
}

export default MapView;
