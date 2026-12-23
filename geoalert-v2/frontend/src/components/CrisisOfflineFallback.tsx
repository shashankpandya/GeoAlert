'use client';
import React, { useEffect, useState } from 'react';
import type { MinimalAlert } from '@/types';
import { getSetting } from '@/lib/offline-db';
import { timeAgo } from '@/lib/api';
import { CrisisAlertCard } from './CrisisAlertCard';

const ORDER = ['extreme', 'severe', 'moderate', 'minor'];

/** Shown only when the live API can't be reached: surfaces alerts saved on this device. */
export function CrisisOfflineFallback() {
  const [state, setState] = useState<{ alerts: MinimalAlert[]; at?: string } | 'none' | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const rec = await getSetting('offline_package') as { value?: { alerts?: MinimalAlert[]; downloadedAt?: string } } | undefined;
        const alerts = rec?.value?.alerts;
        setState(alerts?.length ? { alerts: [...alerts].sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity)), at: rec?.value?.downloadedAt } : 'none');
      } catch { setState('none'); }
    })();
  }, []);

  if (state === null) return <p role="status" style={{ color: 'var(--text-muted)', padding: '8px 0' }}>Checking for alerts saved on this device…</p>;
  if (state === 'none') {
    return (
      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
        No alerts are saved on this device. Next time you are online, open the Live Map and choose
        “Save alerts for offline use” so they are available here.
      </p>
    );
  }
  return (
    <section aria-labelledby="saved-h">
      <h2 id="saved-h" style={{ fontSize: '1rem', fontWeight: 800, marginBottom: 4 }}>Saved alerts ({state.alerts.length})</h2>
      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 12 }}>
        Downloaded {state.at ? timeAgo(state.at) : 'earlier'} — these may be out of date.
      </p>
      <ol style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {state.alerts.map(a => <li key={a.id}><CrisisAlertCard a={a} /></li>)}
      </ol>
    </section>
  );
}
