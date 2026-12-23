'use client';

import React, { useEffect, useRef, useState, useCallback, KeyboardEvent } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as MLMap, MapMouseEvent, GeoJSONSource, ExpressionSpecification } from 'maplibre-gl';
import { AlertFeatureCollection, GeographicCoordinates, Severity } from '@/types';
import { INDIA_BBOX } from '@/lib/quakes';

interface MapViewProps {
  alerts: AlertFeatureCollection;
  userLocation?: GeographicCoordinates;
  selectedAlertId?: string;
  onAlertSelect: (alertId: string) => void;
  offlineMode?: boolean;
  /** Where to look: continental US (alerts) or the whole world (global events) */
  view?: 'us' | 'world' | 'india';
}

const SEV_COLORS: Record<Severity, string> = {
  extreme: '#dc2626', severe: '#ea580c', moderate: '#ca8a04', minor: '#16a34a',
};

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

export function MapView({ alerts, userLocation, selectedAlertId, onAlertSelect, offlineMode = false, view = 'us' }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<'pan' | 'keyboard-navigate'>('pan');
  const [focusIdx, setFocusIdx] = useState(0);
  const [announce, setAnnounce] = useState('');
  const features = alerts.features;
  const onSelectRef = useRef(onAlertSelect);
  useEffect(() => { onSelectRef.current = onAlertSelect; }, [onAlertSelect]);

  const say = useCallback((msg: string) => {
    setAnnounce('');
    setTimeout(() => setAnnounce(msg), 50);
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let m: MLMap | undefined;
    let cancelled = false;
    (async () => {
      const ml = await import('maplibre-gl');
      // See scripts/copy-maplibre-worker.mjs — the bundled worker URL is broken under Next.
      ml.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');
      if (cancelled || !containerRef.current) return; // unmounted (or StrictMode re-run) while loading
      const map = new ml.Map({
        container: containerRef.current!,
        style: { version: 8, sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: 'OpenStreetMap' } }, layers: [{ id: 'osm', type: 'raster', source: 'osm' }] },
        ...(view === 'india' && !userLocation
          ? { bounds: [[INDIA_BBOX[0], INDIA_BBOX[1]], [INDIA_BBOX[2], INDIA_BBOX[3]]] as [[number, number], [number, number]], fitBoundsOptions: { padding: 12 } }
          : { center: (userLocation ? [userLocation.longitude, userLocation.latitude] : view === 'world' ? [10, 22] : [-98.58, 39.83]) as [number, number], zoom: view === 'world' ? 1.6 : 4 }),
        keyboard: true,
        attributionControl: { compact: true },
      });
      m = map;
      mapRef.current = map;
      map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      // Geolocation only runs when the user presses the button — never automatically.
      map.addControl(new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: false }, trackUserLocation: false }), 'top-right');
      map.on('load', () => {
        setLoaded(true);
        map.addSource('alerts', { type: 'geojson', data: alerts });
        map.addLayer({ id: 'alert-fills', type: 'fill', source: 'alerts',
          paint: { 'fill-color': ['match',['get','severity'],'extreme',SEV_COLORS.extreme,'severe',SEV_COLORS.severe,'moderate',SEV_COLORS.moderate,'minor',SEV_COLORS.minor,'#9ca3af'], 'fill-opacity': 0.35 } });
        map.addLayer({ id: 'alert-lines', type: 'line', source: 'alerts',
          paint: { 'line-color': ['match',['get','severity'],'extreme',SEV_COLORS.extreme,'severe',SEV_COLORS.severe,'moderate',SEV_COLORS.moderate,'minor',SEV_COLORS.minor,'#9ca3af'], 'line-width': 2 } });
        const sevColor = ['match',['get','severity'],'extreme',SEV_COLORS.extreme,'severe',SEV_COLORS.severe,'moderate',SEV_COLORS.moderate,'minor',SEV_COLORS.minor,'world','#0e7490','#9ca3af'] as ExpressionSpecification;
        map.addLayer({ id: 'alert-halo', type: 'circle', source: 'alerts', filter: ['==', ['geometry-type'], 'Point'],
          paint: { 'circle-color': sevColor, 'circle-opacity': 0.22, 'circle-radius': 14 } });
        map.addLayer({ id: 'alert-points', type: 'circle', source: 'alerts', filter: ['==', ['geometry-type'], 'Point'],
          paint: { 'circle-color': sevColor, 'circle-radius': 6, 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } });
        for (const id of ['alert-points', 'alert-halo']) {
          map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
          map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
          map.on('click', id, (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
            const pid = e.features?.[0]?.properties?.alertId;
            if (pid) onSelectRef.current(pid);
          });
        }
        map.on('mouseenter', 'alert-fills', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'alert-fills', () => { map.getCanvas().style.cursor = ''; });
        map.on('click', 'alert-fills', (e: MapMouseEvent & { features?: GeoJSON.Feature[] }) => {
          const id = e.features?.[0]?.properties?.alertId;
          if (id) onSelectRef.current(id);
        });
      });
    })();
    return () => { cancelled = true; m?.remove(); mapRef.current = null; };
  }, []); // eslint-disable-line

  useEffect(() => {
    if (mapRef.current && loaded) {
      const src = mapRef.current.getSource('alerts') as GeoJSONSource | undefined;
      if (src) src.setData(alerts);
    }
  }, [alerts, loaded]);

  // Fly to the US or the world when the active layer changes
  const firstView = useRef(true);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !loaded) return;
    if (firstView.current) { firstView.current = false; return; } // the constructor already framed the initial view
    if (view === 'india') { m.fitBounds([[INDIA_BBOX[0], INDIA_BBOX[1]], [INDIA_BBOX[2], INDIA_BBOX[3]]], { padding: 12, duration: 1200 }); return; }
    m.flyTo(view === 'world' ? { center: [10, 22], zoom: 1.6, duration: 1200 } : { center: [-98.58, 39.83], zoom: 4, duration: 1200 });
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
    if (e.key === 'ArrowLeft') { e.preventDefault(); m.panBy([-50,0]); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); m.panBy([50,0]); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); m.panBy([0,-50]); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); m.panBy([0,50]); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); m.zoomIn(); }
    else if (e.key === '-') { e.preventDefault(); m.zoomOut(); }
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
