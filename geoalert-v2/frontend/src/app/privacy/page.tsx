'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { clearOfflineAlerts, putSetting } from '@/lib/offline-db';

type Done = '' | 'location' | 'alerts' | 'display';

export default function PrivacyPage() {
  const [done, setDone] = useState<Done>('');
  const flash = (d: Done) => { setDone(d); setTimeout(() => setDone(''), 3500); };

  const clearLocation = () => {
    try { ['geoalert-location', 'geoalert-location-consent'].forEach(k => localStorage.removeItem(k)); sessionStorage.removeItem('geoalert-crisis-pos'); } catch { /* storage blocked */ }
    flash('location');
  };
  const clearAlerts = async () => { try { await clearOfflineAlerts(); await putSetting('offline_package', null); } catch { /* none saved */ } flash('alerts'); };
  const clearDisplay = () => { try { ['geoalert-a11y-prefs', 'ga-theme', 'ga-region'].forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ } flash('display'); };

  return (
    <div className="ga-container" style={{ maxWidth: 760, paddingTop: 'clamp(28px,5vw,56px)', paddingBottom: 64 }}>
      <h1 className="ga-page-title" style={{ fontSize: 'clamp(1.8rem,4vw,2.5rem)', marginBottom: 10 }}>Privacy</h1>
      <p style={{ fontSize: '1.05rem', lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 36 }}>
        GeoAlert has no accounts, no ads and no analytics. Everything below is what the site actually does,
        so you can check it against your browser’s developer tools.
      </p>

      <section aria-labelledby="p-device" className="h-prose">
        <h2 id="p-device">What stays on your device</h2>
        <dl>
          <dt>Your location</dt>
          <dd>Only if you press “Use my location”. It is rounded to about 1 km and kept in your browser. The matching against alert areas happens on your device — the coordinates are never sent to GeoAlert.</dd>
          <dt>Saved alerts</dt>
          <dd>If you choose “Save alerts on this device”, a copy is kept in your browser’s storage so it can be read offline.</dd>
          <dt>Display choices</dt>
          <dd>Theme, text size, contrast, motion and your last map region are saved in your browser so they are remembered next time.</dd>
        </dl>
      </section>

      <section aria-labelledby="p-third" className="h-prose">
        <h2 id="p-third">Who else sees a request from you</h2>
        <p>Loading the map and alerts means your browser contacts other services directly. Each one can see your IP address and the page you are on, as with any website:</p>
        <ul>
          <li><strong>OpenStreetMap</strong> — map tiles.</li>
          <li><strong>NASA EONET</strong> and the <strong>USGS</strong> — natural events and earthquakes.</li>
          <li><strong>The GeoAlert alert service</strong> — US weather warnings (National Weather Service data). It receives no location from you.</li>
          <li><strong>Google Fonts</strong>, fetched once when the site is built and served from our own address afterwards.</li>
        </ul>
      </section>

      <section aria-labelledby="p-not" className="h-prose">
        <h2 id="p-not">What we don’t do</h2>
        <ul>
          <li>No advertising, tracking pixels or third-party analytics.</li>
          <li>No cookies.</li>
          <li>No selling or sharing of location, because we never receive it.</li>
        </ul>
      </section>

      <section aria-labelledby="p-ctl" className="h-prose">
        <h2 id="p-ctl">Remove what is stored</h2>
        <p>Each button deletes that data from this browser immediately.</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className="ga-btn ga-btn-ghost" onClick={clearLocation}>Forget my location</button>
          <button type="button" className="ga-btn ga-btn-ghost" onClick={clearAlerts}>Delete saved alerts</button>
          <button type="button" className="ga-btn ga-btn-ghost" onClick={clearDisplay}>Reset display choices</button>
        </div>
        <p role="status" style={{ minHeight: '1.5em', marginTop: 10, fontWeight: 600 }}>
          {done === 'location' && 'Location removed.'}{done === 'alerts' && 'Saved alerts deleted.'}{done === 'display' && 'Display choices reset. Reload to see the defaults.'}
        </p>
      </section>

      <p style={{ marginTop: 28, fontSize: '0.9rem' }}><Link href="/">Back to the home page</Link></p>
    </div>
  );
}
