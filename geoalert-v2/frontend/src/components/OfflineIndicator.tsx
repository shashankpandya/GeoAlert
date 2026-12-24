'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { absoluteTime, relativeAge, viewerTimeZone } from '@/lib/time-format';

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

/** Time of the saved copy the service worker is serving, or null while data is live. */
function useOfflineCopy(): string | null {
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  useEffect(() => {
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    if (!sw) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'geoalert:offline-copy') setCachedAt(e.data.cachedAt);
      if (e.data?.type === 'geoalert:live') setCachedAt(null);
    };
    sw.addEventListener('message', onMessage);
    sw.startMessages?.();
    return () => sw.removeEventListener('message', onMessage);
  }, []);
  return cachedAt;
}

export function OfflineIndicator({ lastSyncTime, staleAlertCount = 0 }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  const cachedAt = useOfflineCopy();
  if (isOnline && !cachedAt && staleAlertCount === 0) return null;

  const from = cachedAt ?? lastSyncTime ?? null;
  const parts: string[] = [];
  if (!isOnline) parts.push('You are offline.');
  else if (cachedAt) parts.push('The alert service could not be reached.');
  if (from && (!isOnline || cachedAt)) parts.push(`Showing an offline copy from ${relativeAge(from)} (${absoluteTime(from, viewerTimeZone())}).`);
  if (staleAlertCount > 0) parts.push(`${staleAlertCount} alert${staleAlertCount === 1 ? '' : 's'} may be out of date.`);

  return (
    <div role="status" aria-live="polite" style={{
      position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: '92vw',
      background: '#92400e', color: '#fff', padding: '10px 18px', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,.2)',
      fontSize: '0.9rem', fontWeight: 600, zIndex: 1000, textAlign: 'center',
    }}>
      <span aria-hidden="true">⚠ </span>{parts.join(' ')}
    </div>
  );
}

export default OfflineIndicator;
