'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Map as MLMap, GeoJSONSource, ExpressionSpecification } from 'maplibre-gl';
import { fetchAlerts } from '@/lib/api';
import { fetchWorldEvents } from '@/lib/eonet';
import type { Alert } from '@/types';

const COLORS = { extreme: '#e11d48', severe: '#ea580c', moderate: '#d97706', minor: '#16a34a' };

function center(g: GeoJSON.Geometry | undefined): [number, number] | null {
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
        center: [-40, 22], zoom: fitZoom(ref.current), minZoom: 0.5, maxZoom: 4,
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
        const color = ['match', ['get', 'severity'], 'extreme', COLORS.extreme, 'severe', COLORS.severe, 'moderate', COLORS.moderate, 'world', '#f59e0b', COLORS.minor] as ExpressionSpecification;
        m.addSource('pts', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'halo', type: 'circle', source: 'pts', paint: { 'circle-color': color, 'circle-opacity': 0.25, 'circle-radius': 10 } });
        m.addLayer({ id: 'core', type: 'circle', source: 'pts', paint: { 'circle-color': color, 'circle-radius': 4.5, 'circle-stroke-width': 1.5, 'circle-stroke-color': '#ffffff' } });

        Promise.allSettled([fetchAlerts(100, 10000), fetchWorldEvents(150, 12000)]).then(([a, w]) => {
          if (cancelled) return;
          const alerts: Alert[] = a.status === 'fulfilled' ? a.value : [];
          const world: Alert[] = w.status === 'fulfilled' ? w.value : [];
          setCounts({ alerts: a.status === 'fulfilled' ? alerts.length : null, world: w.status === 'fulfilled' ? world.length : null });
          const features = [...alerts, ...world].flatMap(x => {
            const c = center(x.geometry);
            return c ? [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: c }, properties: { severity: x.origin === 'world' ? 'world' : x.severity } }] : [];
          });
          (m.getSource('pts') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
        });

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

  const total = (counts.alerts ?? 0) + (counts.world ?? 0);
  return (
    <div className="ga-globe-wrap">
      <div className="ga-globe-glow" aria-hidden="true" />
      <div className="ga-globe" aria-hidden="true">
        <div ref={ref} style={{ position: 'absolute', inset: 0 }} />
        {!ready && <div className="ga-globe-loading"><span className="ga-spinner" style={{ width: 28, height: 28, borderWidth: 3 }} /></div>}
      </div>

      <Link href="/map" className="ga-float ga-float-a" aria-label="Open the live map">
        <span className="ga-float-dot" aria-hidden="true" />
        <span>
          <strong>{counts.alerts === null && counts.world === null ? 'Live data' : `${total.toLocaleString()} events on Earth`}</strong>
          <small>{counts.alerts !== null ? `${counts.alerts} official alerts` : 'Official alerts'}{counts.world !== null ? ` · ${counts.world} world events` : ''}</small>
        </span>
      </Link>
      <div className="ga-float ga-float-b" aria-hidden="true">
        <span aria-hidden="true">🖱️</span><small>Drag to spin the globe</small>
      </div>
    </div>
  );
}
