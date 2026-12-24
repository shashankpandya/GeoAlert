'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Map as MLMap, GeoJSONSource, ExpressionSpecification } from 'maplibre-gl';
import type { CapAlert } from '@/types/cap-normalized';
import { loadCap } from './LiveAlertPreview';
import { isExpired } from '@/config/safety-invariants';

const COLORS = { Extreme: '#e11d48', Severe: '#ea580c', Moderate: '#d97706', Minor: '#16a34a', Unknown: '#64748b' };

function center(g: CapAlert['area']['geometry']): [number, number] | null {
  if (!g) return null;
  let sx = 0, sy = 0, n = 0;
  const walk = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number') { sx += c[0]; sy += c[1] as number; n++; } else c.forEach(walk);
  };
  walk((g as { coordinates?: unknown }).coordinates);
  return n ? [sx / n, sy / n] : null;
}

/** Zoom at which the globe's diameter ≈ 104% of the container (empirical: diameter ≈ 141·2^zoom px). */
function fitZoom(el: HTMLElement) {
  return Math.max(0.6, Math.log2((Math.min(el.clientWidth, el.clientHeight) * 1.04) / 141));
}

/** Decorative, slowly rotating globe with live events. Real data only — empty if nothing loads. */
export function HeroGlobe() {
  const ref = useRef<HTMLDivElement>(null);
  const [counts, setCounts] = useState<{ alerts: number | null; world: number | null }>({ alerts: null, world: null });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false, raf = 0;
    let map: MLMap | undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      || document.documentElement.getAttribute('data-motion') === 'reduce';

    (async () => {
      const ml = await import('maplibre-gl');
      ml.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');
      if (cancelled || !ref.current) return;
      const m = new ml.Map({
        container: ref.current,
        style: {
          version: 8,
          projection: { type: 'globe' },
          sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 6, attribution: '© OpenStreetMap contributors' } },
          layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
        },
        center: [60, 22], zoom: fitZoom(ref.current), minZoom: 0.5, maxZoom: 4,
        attributionControl: { compact: true }, keyboard: false, cooperativeGestures: true,
        dragRotate: false, pitchWithRotate: false, touchPitch: false,
      } as ConstructorParameters<typeof ml.Map>[0]);
      map = m;
      const ro = new ResizeObserver(() => { if (ref.current) { const z = fitZoom(ref.current); m.setMinZoom(z - 0.3); m.setZoom(z); } });
      ro.observe(ref.current);
      m.once('remove', () => ro.disconnect());
      let paused = false, resumeT: ReturnType<typeof setTimeout>;
      const pause = () => { paused = true; clearTimeout(resumeT); };
      const resume = () => { clearTimeout(resumeT); resumeT = setTimeout(() => { paused = false; }, 3500); };
      m.on('mousedown', pause); m.on('touchstart', pause); m.on('dragend', resume); m.on('mouseup', resume); m.on('touchend', resume);

      m.on('load', () => {
        if (cancelled) return;
        setReady(true);
        const color = ['match', ['get', 'severity'], 'Extreme', COLORS.Extreme, 'Severe', COLORS.Severe, 'Moderate', COLORS.Moderate, 'Minor', COLORS.Minor, COLORS.Unknown] as ExpressionSpecification;
        m.addSource('pts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'halo', type: 'circle', source: 'pts', paint: { 'circle-color': color, 'circle-opacity': 0.25, 'circle-radius': 10 } });
        m.addLayer({ id: 'core', type: 'circle', source: 'pts', paint: { 'circle-color': color, 'circle-radius': 4.5, 'circle-stroke-width': 1.5, 'circle-stroke-color': '#ffffff' } });

        loadCap().then(data => {
          if (cancelled) return;
          const live = data.alerts.filter(a => !isExpired(a) && a.msgType !== 'Cancel');
          const warnings = live.filter(a => a.authority === 'official').length;
          // With a source missing, a count would read as "this is all there is".
          if (!data.feeds.some(f => f.state === 'down' || f.state === 'stale')) setCounts({ alerts: warnings, world: live.length - warnings });
          const features = live.flatMap(x => {
            const c = center(x.area.geometry);
            return c ? [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: c }, properties: { severity: x.severity } }] : [];
          });
          (m.getSource('pts') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
        }).catch(() => { /* decorative: stays empty when nothing loads */ });

        if (!reduce) {
          let last = performance.now();
          const tick = (t: number) => {
            const dt = Math.min(64, t - last); last = t;
            if (!paused && !document.hidden) {
              const c = m.getCenter();
              m.setCenter([c.lng + dt * 0.006, c.lat]);
            }
            const pulse = (Math.sin(t / 700) + 1) / 2;
            if (m.getLayer('halo')) { m.setPaintProperty('halo', 'circle-radius', 8 + pulse * 9); m.setPaintProperty('halo', 'circle-opacity', 0.32 - pulse * 0.2); }
            raf = requestAnimationFrame(tick);
          };
          raf = requestAnimationFrame(tick);
        }
      });
    })();

    return () => { cancelled = true; cancelAnimationFrame(raf); map?.remove(); };
  }, []);

  return (
    <div>
      <div className="ga-globe-wrap">
        <div className="ga-globe" aria-hidden="true">
          <div ref={ref} style={{ position: 'absolute', inset: 0 }} />
          {!ready && <div className="ga-globe-loading"><span className="ga-spinner" style={{ width: 28, height: 28, borderWidth: 3 }} /></div>}
        </div>
      </div>
      <p className="h-caption">
        {counts.alerts === null && counts.world === null
          ? 'Drag to rotate the globe. '
          : `${(counts.alerts ?? 0).toLocaleString()} official warnings and ${(counts.world ?? 0).toLocaleString()} observed events. Drag to rotate. `}
        <Link href="/map">Open the map</Link>
      </p>
    </div>
  );
}
