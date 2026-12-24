'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { loadCap } from './LiveAlertPreview';
import { isExpired } from '@/config/safety-invariants';

const LABEL: Record<string, string> = {
  wildfires: 'Wildfires', severeStorms: 'Storms', volcanoes: 'Volcanoes', floods: 'Floods', seaLakeIce: 'Sea and lake ice',
  drought: 'Drought', landslides: 'Landslides', dustHaze: 'Dust and haze', snow: 'Snow', tempExtremes: 'Temperature extremes',
  waterColor: 'Water colour', manmade: 'Man-made events', earthquakes: 'Earthquakes',
};

/** Open world events grouped by type, with real counts from NASA EONET. */
export function TopicCounts() {
  const [rows, setRows] = useState<{ id: string; label: string; n: number }[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadCap().then(data => {
      if (!alive) return;
      const eonet = data.feeds.find(f => f.feed === 'eonet');
      const events = data.alerts.filter(a => a.feed === 'eonet' && !isExpired(a));
      // An empty list from a feed that has not answered is not "no events".
      if (!events.length && eonet?.state !== 'ok' && eonet?.state !== 'empty') { setFailed(true); return; }
      const m = new Map<string, { label: string; n: number }>();
      events.forEach(e => {
        const id = e.category || 'other';
        const cur = m.get(id) ?? { label: LABEL[id] ?? id, n: 0 };
        cur.n++; m.set(id, cur);
      });
      setRows([...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.n - a.n));
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  if (failed) return <p className="h-muted">NASA’s event feed isn’t responding right now. <Link href="/map?layer=world">Open the world layer on the map</Link> to try again.</p>;
  if (!rows) return <p className="h-muted" aria-busy="true">Loading open events…</p>;
  if (!rows.length) return <p className="h-muted">NASA currently lists no open events.</p>;
  return (
    <ul className="h-topics">
      {rows.map(r => (
        <li key={r.id}>
          <Link href={`/map?layer=world&q=${encodeURIComponent(r.label.split(' ')[0].toLowerCase())}`}>
            <span>{r.label}</span><span className="h-n">{r.n}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
