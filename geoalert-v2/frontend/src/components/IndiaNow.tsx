'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Alert } from '@/types';
import { fetchQuakes, inIndiaRegion } from '@/lib/quakes';
import { fetchWorldEvents } from '@/lib/eonet';
import { timeAgo, fetchAlertsPaged } from '@/lib/api';

/** Official warnings, recent earthquakes and open natural events in and around India. Real data only. */
export function IndiaNow() {
  const [items, setItems] = useState<Alert[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.allSettled([fetchQuakes(), fetchWorldEvents(200), fetchAlertsPaged(1000, 12000)]).then(([q, e, o]) => {
      if (!alive) return;
      if (q.status === 'rejected' && e.status === 'rejected' && o.status === 'rejected') { setFailed(true); return; }
      const official = (o.status === 'fulfilled' ? o.value.alerts : []).filter(a => inIndiaRegion(a.geometry));
      const rest = [...(q.status === 'fulfilled' ? q.value : []), ...(e.status === 'fulfilled' ? e.value : [])].filter(a => inIndiaRegion(a.geometry));
      const bySev = ['extreme', 'severe', 'moderate', 'minor'];
      official.sort((a, b) => bySev.indexOf(a.severity) - bySev.indexOf(b.severity));
      rest.sort((a, b) => +new Date(b.effective) - +new Date(a.effective));
      setItems([...official, ...rest]); // official warnings first
    });
    return () => { alive = false; };
  }, []);

  if (failed) return <p className="h-muted">The alert, USGS and NASA services aren’t responding right now. <Link href="/map?region=india">Open the India map</Link> to try again.</p>;
  if (!items) return <div aria-busy="true">{[1, 2, 3, 4].map(i => <div key={i} className="ga-skeleton" style={{ height: 48, marginBottom: 8 }} />)}</div>;
  if (!items.length) return <p className="h-muted">No official warnings, no earthquakes of magnitude 2.5 or more and no open NASA events in the region. <Link href="/map?region=india">Open the India map</Link>.</p>;

  return (
    <>
      <ul className="h-alerts">
        {items.slice(0, 6).map(a => {
          const quake = a.category === 'earthquakes';
          const warning = a.origin !== 'world';
          return (
            <li key={a.id} className="h-alert" style={{ ['--sev-color' as string]: a.origin !== 'world' ? `var(--sev-${a.severity})` : 'var(--accent)' }}>
              <Link href="/map?region=india">
                <span className="h-sev" style={{ color: warning ? `var(--sev-${a.severity})` : 'var(--text-muted)' }}>{warning ? a.severity : quake ? 'Earthquake' : 'Event'}</span>
                <span className="h-ev">{quake ? a.event.replace(' earthquake', '') : a.event}</span>
                <span className="h-ar">{quake ? a.areas[0] : a.areas[0] ?? 'Natural event'}</span>
                <span className="h-tm">{timeAgo(a.effective)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="h-more"><Link href="/map?region=india">{items.length} in total — see them on the map</Link></p>
    </>
  );
}
