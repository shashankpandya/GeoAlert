'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Alert } from '@/types';
import { fetchQuakes, inIndiaRegion } from '@/lib/quakes';
import { fetchWorldEvents } from '@/lib/eonet';
import { timeAgo } from '@/lib/api';

/** Recent earthquakes and open natural events in and around India. Real data only. */
export function IndiaNow() {
  const [items, setItems] = useState<Alert[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.allSettled([fetchQuakes(), fetchWorldEvents(200)]).then(([q, e]) => {
      if (!alive) return;
      if (q.status === 'rejected' && e.status === 'rejected') { setFailed(true); return; }
      const all = [...(q.status === 'fulfilled' ? q.value : []), ...(e.status === 'fulfilled' ? e.value : [])];
      setItems(all.filter(a => inIndiaRegion(a.geometry)).sort((a, b) => +new Date(b.effective) - +new Date(a.effective)));
    });
    return () => { alive = false; };
  }, []);

  if (failed) return <p className="h-muted">USGS and NASA aren’t responding right now. <Link href="/map?region=india">Open the India map</Link> to try again.</p>;
  if (!items) return <div aria-busy="true">{[1, 2, 3, 4].map(i => <div key={i} className="ga-skeleton" style={{ height: 48, marginBottom: 8 }} />)}</div>;
  if (!items.length) return <p className="h-muted">No earthquakes of magnitude 2.5 or more and no open NASA events in the region in the past 7 days. <Link href="/map?region=india">Open the India map</Link>.</p>;

  return (
    <>
      <ul className="h-alerts">
        {items.slice(0, 6).map(a => {
          const quake = a.category === 'earthquakes';
          return (
            <li key={a.id} className="h-alert sev-minor" style={{ ['--sev-color' as string]: 'var(--accent)' }}>
              <Link href="/map?region=india">
                <span className="h-sev" style={{ color: 'var(--text-muted)' }}>{quake ? 'Earthquake' : 'Event'}</span>
                <span className="h-ev">{quake ? a.event.replace(' earthquake', '') : a.event}</span>
                <span className="h-ar">{quake ? a.areas[0] : a.areas[0] ?? 'Natural event'}</span>
                <span className="h-tm">{timeAgo(a.effective)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="h-more"><Link href="/map?region=india">{items.length} in the past 7 days — see them on the map</Link></p>
    </>
  );
}
