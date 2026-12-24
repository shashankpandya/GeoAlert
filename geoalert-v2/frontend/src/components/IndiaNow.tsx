'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { isExpired, safetyOrder, SEVERITY_RANK } from '@/config/safety-invariants';
import { alertTiming, viewerTimeZone } from '@/lib/time-format';
import type { CapAlertsResponse } from '@/types/cap-normalized';
import { SeverityMark } from './SeverityMark';
import { FeedWarning, loadCap } from './LiveAlertPreview';

/** Official warnings and observed events in and around India. Real data only. */
export function IndiaNow() {
  const [data, setData] = useState<CapAlertsResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadCap('india').then(d => { if (alive) setData(d); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  if (failed) return <p className="h-muted" role="alert">The alert service isn’t responding right now. This does not mean there are no warnings. <Link href="/map?region=india">Open the India map</Link> to try again.</p>;
  if (!data) return <div aria-busy="true">{[1, 2, 3, 4].map(i => <div key={i} className="ga-skeleton" style={{ height: 48, marginBottom: 8 }} />)}</div>;

  const items = safetyOrder(
    data.alerts.filter(a => !isExpired(a) && a.msgType !== 'Cancel'),
    a => (a.authority === 'official' ? 1e14 : 0) + SEVERITY_RANK[a.severity] * 1e13 + Date.parse(a.sent) / 1e3,
  );
  if (!items.length) return <><FeedWarning data={data} /><p className="h-muted">No active entries for the region were received from our sources. <Link href="/map?region=india">Open the India map</Link>.</p></>;

  return (
    <>
      <FeedWarning data={data} />
      <ul className="h-alerts">
        {items.slice(0, 6).map(a => (
          <li key={a.id} className={`h-alert sev-${a.severity === 'Unknown' ? 'unrated' : a.severity.toLowerCase()}`}>
            <Link href="/map?region=india">
              <span className="h-sev"><SeverityMark severity={a.severity} /></span>
              <span className="h-ev">{a.info.event}</span>
              <span className="h-ar">{a.area.areaDesc || 'Area not specified'} · {a.authority === 'official' ? a.sender : a.authority === 'community' ? 'Community, unverified' : 'Observed event'}</span>
              <span className="h-tm">{alertTiming(a.sent, a.expires, viewerTimeZone())}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="h-more"><Link href="/map?region=india">{items.length} in total: see them on the map</Link></p>
    </>
  );
}
