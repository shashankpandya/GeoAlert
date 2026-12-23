'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { processSyncQueue } from '@/lib/offline-db';

interface OfflineIndicatorProps {
  lastSyncTime?: string | null;
  staleAlertCount?: number;
}

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

export function useOnlineStatus(): boolean {
  // The server render assumes online; the browser value is used after hydration.
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

export function OfflineIndicator({ lastSyncTime, staleAlertCount = 0 }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  const [syncing, setSyncing] = useState(false);
  const [justRestored, setJustRestored] = useState(false);

  // Detect "came back online" from the browser event itself, not from an effect on state
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onRestore = () => {
      setJustRestored(true);
      setSyncing(true);
      processSyncQueue().finally(() => {
        setSyncing(false);
        timer = setTimeout(() => setJustRestored(false), 3000);
      });
    };
    window.addEventListener('online', onRestore);
    return () => { window.removeEventListener('online', onRestore); if (timer) clearTimeout(timer); };
  }, []);

  // Hide when online and not showing restoration toast
  if (isOnline && !justRestored) return null;

  const bgColor = isOnline ? '#15803d' : '#b45309';
  const message = isOnline
    ? syncing ? 'Connection restored — syncing...' : 'Back online!'
    : `Offline${
        lastSyncTime ? ` — cached data from ${new Date(lastSyncTime).toLocaleTimeString()}` : ''
      }${
        staleAlertCount > 0 ? ` (${staleAlertCount} stale alerts)` : ''
      }`;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)',
        background: bgColor, color: '#fff', padding: '10px 20px', borderRadius: '8px',
        boxShadow: '0 4px 12px rgba(0,0,0,.2)', fontSize: '0.9rem', fontWeight: 600,
        zIndex: 1000, maxWidth: '90vw', textAlign: 'center',
        display: 'flex', alignItems: 'center', gap: '8px',
      }}
    >
      <span aria-hidden="true">{isOnline ? '✓' : '⚠'}</span>
      {message}
    </div>
  );
}

export default OfflineIndicator;
