'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { deleteSavedAlerts, forgetLocation, resetDisplayChoices } from '@/lib/local-db';
import { resetRankingModel } from '@/lib/ranking';

const ACTIONS = [
  { label: 'Forget my location', run: forgetLocation, done: 'Location removed.' },
  { label: 'Delete saved alerts', run: deleteSavedAlerts, done: 'Saved alerts deleted.' },
  { label: 'Reset display choices', run: resetDisplayChoices, done: 'Display choices reset. Reload to see the defaults.' },
  { label: 'Reset my local ranking model', run: resetRankingModel, done: 'Ranking model reset. Nothing learned is kept.' },
];

export default function PrivacyPage() {
  const [status, setStatus] = useState('');

  const act = async (a: (typeof ACTIONS)[number]) => {
    try { await a.run(); setStatus(a.done); }
    catch { setStatus('Could not delete: this browser is blocking storage. Clear site data in your browser settings.'); }
  };

  return (
    <div className="ga-container" style={{ maxWidth: 760, paddingTop: 'clamp(28px,5vw,56px)', paddingBottom: 64 }}>
      <h1 className="ga-page-title" style={{ fontSize: 'clamp(1.8rem,4vw,2.5rem)', marginBottom: 10 }}>Privacy</h1>
      <p style={{ fontSize: '1.05rem', lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 36 }}>
        GeoAlert has no accounts, no ads, no cookies of its own and no analytics. This page lists what the site
        stores and which services receive a request, so you can check it with your browser’s developer tools.
      </p>

      <section aria-labelledby="p-device" className="h-prose">
        <h2 id="p-device">What stays on your device</h2>
        <dl>
          <dt>Your location</dt>
          <dd>Only if you press “Use my location”. It is rounded to about 1 km, and matching it against alert areas happens in your browser. It is not sent to GeoAlert. If remembered, it is kept on this device in IndexedDB (<code>geoalert-offline</code>).</dd>
          <dt>Saved alerts</dt>
          <dd>If you choose “Save alerts on this device”, a copy is kept in IndexedDB. Expired alerts are removed when the copy is next read.</dd>
          <dt>Offline copies of pages</dt>
          <dd>A service worker keeps the last copy of pages and of the alert list in your browser’s cache storage, so they open without a connection. These copies are marked with the time they were taken.</dd>
          <dt>Ranking of informational alerts</dt>
          <dd>Which lower-priority alerts you open, dismiss or mute is used to order them. The model and a short log of recent choices are kept in IndexedDB (<code>geoalert-rl</code>): time of day, connection speed, type of hazard, a rough distance band and how often you dismissed. Never coordinates, and nothing is uploaded. Official extreme or immediate warnings and evacuation instructions are never affected.</dd>
          <dt>Display choices</dt>
          <dd>Theme, text size, contrast, motion and your last map region are kept in local storage.</dd>
        </dl>
      </section>

      <section aria-labelledby="p-third" className="h-prose">
        <h2 id="p-third">Who receives a request from you</h2>
        <p>Every website you contact can see your IP address and browser details.</p>
        <ul>
          <li><strong>GeoAlert’s host (Vercel)</strong>: every page and the alert list at <code>/api/alerts</code>. The host keeps its own request logs. Our server, not your browser, fetches the official feeds (NDMA SACHET, IMD, USGS, US National Weather Service, NASA EONET, GDACS), so those agencies do not see you.</li>
          <li><strong>OpenStreetMap</strong> (<code>tile.openstreetmap.org</code>): map pictures, on pages with a map or globe. The tiles requested reveal which area you are looking at, including your own area if you move the map there. The map’s “locate me” button moves it to a district-sized view around you, so OpenStreetMap can tell roughly which district that is.</li>
          <li>Links to source agencies open their own sites, which have their own policies.</li>
        </ul>
        <p>Fonts are served from this site. Your browser does not contact Google Fonts.</p>
      </section>

      <section aria-labelledby="p-classic" className="h-prose">
        <h2 id="p-classic">The Classic version works differently</h2>
        <p>The older pages under <a href="/classic/index.html">/classic/</a> load data straight from other services, so your browser contacts them directly:</p>
        <ul>
          <li>Code libraries from unpkg, cdnjs and jsDelivr; globe textures from threejs.org and GitHub.</li>
          <li>Events and measurements from NASA (EONET, DONKI), USGS, NOAA space weather and REST Countries.</li>
          <li>Map pictures from OpenStreetMap, Esri, OpenTopoMap and Stadia Maps.</li>
          <li>Place names you type go to OpenStreetMap’s Nominatim search, and weather lookups go to Open-Meteo. “Use my location” there sends Open-Meteo your position rounded to about 1 km.</li>
          <li>The separate Classic weather page also calls OpenWeatherMap and loads icons from several image sites.</li>
        </ul>
        <p>Classic keeps your theme, saved places and alert level in local storage (keys beginning <code>ep_</code>). Clear them with your browser’s site data settings.</p>
      </section>

      <section aria-labelledby="p-ctl" className="h-prose">
        <h2 id="p-ctl">Remove what is stored</h2>
        <p>Each button deletes that data from this browser immediately.</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          {ACTIONS.map(a => <button key={a.label} type="button" className="ga-btn ga-btn-ghost" onClick={() => act(a)}>{a.label}</button>)}
        </div>
        <p role="status" style={{ minHeight: '1.5em', marginTop: 10, fontWeight: 600 }}>{status}</p>
      </section>

      <p style={{ marginTop: 28, fontSize: '0.9rem' }}><Link href="/">Back to the home page</Link></p>
    </div>
  );
}
