'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Alert } from '@/types';
import { fetchAlertsPaged, SEVERITY_ORDER, timeAgo } from '@/lib/api';
import { hasRealLocation } from '@/lib/geo';

/** Home-page list of the most severe active alerts. Real data only. */
export function LiveAlertPreview() {
  const [state, setState] = useState<{ alerts: Alert[]; total: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchAlertsPaged(200, 12000)
      .then(r => { if (alive) setState(r); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  if (failed) return (
    <p className="h-muted">The alert service isn’t responding right now (it can take up to a minute to wake). <Link href="/crisis">Crisis Mode</Link> keeps retrying and can show alerts saved on your device.</p>
  );
  if (!state) return <div aria-busy="true">{[1, 2, 3, 4].map(i => <div key={i} className="ga-skeleton" style={{ height: 52, marginBottom: 8 }} />)}</div>;

  const top = [...state.alerts]
    .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || +new Date(b.effective) - +new Date(a.effective))
    .slice(0, 6);
  if (!top.length) return <p className="h-muted">No active alerts are reported by our sources right now. This list checks again every time you open the page.</p>;

  return (
    <>
      <ul className="h-alerts">
        {top.map(a => (
          <li key={a.id} className={`h-alert sev-${a.severity}`}>
            <Link href={hasRealLocation(a.geometry) ? `/map?q=${encodeURIComponent(a.event)}` : '/map'}>
              <span className="h-sev">{a.severity}</span>
              <span className="h-ev">{a.event}</span>
              <span className="h-ar">{a.areas?.slice(0, 3).join(', ') || 'Area not specified'}</span>
              <span className="h-tm">{timeAgo(a.effective as string)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="h-more"><Link href="/map">All {state.total.toLocaleString()} active alerts on the map</Link> · <Link href="/crisis">as plain text</Link></p>
    </>
  );
}
