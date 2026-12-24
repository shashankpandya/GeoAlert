'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchCapAlerts } from '@/lib/cap-client';
import { rankAlerts, recordFeedback } from '@/lib/ranking';
import { loadLocation } from '@/lib/local-db';
import { getGuidance, GUIDANCE_NOTE } from '@/lib/guidance';
import { isExpired, isLearnable, isProtected } from '@/config/safety-invariants';
import { alertTiming, viewerTimeZone } from '@/lib/time-format';
import type { CapAlert, CapAlertsResponse } from '@/types/cap-normalized';
import { SeverityMark } from './SeverityMark';

const SHOWN = 8;
const HIDDEN_KEY = 'geoalert-dismissed';
const cache = new Map<string, { at: number; promise: Promise<CapAlertsResponse> }>();

/** The home page has several widgets; they share one request per region. */
export function loadCap(region: 'india' | 'world' = 'world'): Promise<CapAlertsResponse> {
  const hit = cache.get(region);
  if (hit && Date.now() - hit.at < 60_000) return hit.promise;
  const promise = fetchCapAlerts({ region });
  cache.set(region, { at: Date.now(), promise });
  promise.catch(() => cache.delete(region));
  return promise;
}

export function FeedWarning({ data }: { data: CapAlertsResponse }) {
  const bad = data.feeds.filter(f => f.state === 'down' || f.state === 'stale');
  if (!bad.length) return null;
  return <p className="h-muted" role="status"><strong>Not up to date:</strong> {bad.map(f => f.name).join(', ')}. Warnings may be missing. <Link href="/status">Status</Link></p>;
}

function readHidden(): Set<string> {
  try { return new Set(JSON.parse(sessionStorage.getItem(HIDDEN_KEY) || '[]')); } catch { return new Set(); }
}

/** Active warnings, safety order first. Lower-severity items are ordered by the on-device model. */
export function LiveAlertPreview() {
  const [state, setState] = useState<{ data: CapAlertsResponse; list: CapAlert[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await loadCap();
        const live = data.alerts.filter(a => !isExpired(a) && a.msgType !== 'Cancel');
        const position = await loadLocation().catch(() => null);
        const list = await rankAlerts(live, { position }).catch(() => live);
        if (alive) { setState({ data, list }); setHidden(readHidden()); }
      } catch { if (alive) setFailed(true); }
    })();
    return () => { alive = false; };
  }, []);

  if (failed) return (
    <p className="h-muted" role="alert">The alert service isn’t responding right now. This does not mean there are no warnings. <Link href="/crisis">Crisis Mode</Link> can show alerts saved on your device.</p>
  );
  if (!state) return <div aria-busy="true">{[1, 2, 3, 4].map(i => <div key={i} className="ga-skeleton" style={{ height: 52, marginBottom: 8 }} />)}</div>;

  const { data, list } = state;
  const visible = list.filter(a => !(isLearnable(a) && hidden.has(a.id)));
  const top = visible.slice(0, SHOWN);
  const moreUrgent = visible.slice(SHOWN).filter(isProtected).length;

  const openGuidance = (a: CapAlert) => {
    if (open === a.id) { setOpen(null); return; }
    setOpen(a.id);
    if (isLearnable(a)) void recordFeedback(a, 'open_guidance');
  };
  const dismiss = (a: CapAlert) => {
    const next = new Set(hidden).add(a.id);
    setHidden(next);
    try { sessionStorage.setItem(HIDDEN_KEY, JSON.stringify([...next])); } catch { /* storage blocked */ }
    void recordFeedback(a, 'dismiss');
  };

  return (
    <>
      <FeedWarning data={data} />
      {!top.length ? <p className="h-muted">{list.length ? 'You have dismissed everything listed for now.' : 'No active alerts were received from our sources.'}</p> : (
        <ul className="h-alerts">
          {top.map(a => {
            const g = getGuidance(`${a.info.event} ${a.category}`);
            return (
              <li key={a.id} className={`h-alert sev-${a.severity === 'Unknown' ? 'unrated' : a.severity.toLowerCase()}`}>
                <Link href={`/map?q=${encodeURIComponent(a.info.event)}`}>
                  <span className="h-sev"><SeverityMark severity={a.severity} /></span>
                  <span className="h-ev">{a.info.event}</span>
                  <span className="h-ar">{a.area.areaDesc || 'Area not specified'}</span>
                  <span className="h-tm">{alertTiming(a.sent, a.expires, viewerTimeZone())}</span>
                </Link>
                <div className="h-act">
                  <span className="h-muted">{a.authority === 'official' ? `Official: ${a.sender}` : a.authority === 'community' ? 'Community report, unverified' : `Observed event: ${a.sender}`}</span>
                  <button type="button" className="ga-btn ga-btn-ghost ga-btn-sm" aria-expanded={open === a.id} onClick={() => openGuidance(a)}>Open guidance<span className="sr-only"> for {a.info.event}</span></button>
                  {isLearnable(a) && <button type="button" className="ga-btn ga-btn-ghost ga-btn-sm" onClick={() => dismiss(a)}>Dismiss<span className="sr-only"> {a.info.event}</span></button>}
                </div>
                {open === a.id && (
                  <div className="h-guide">
                    {a.info.instruction && <p style={{ whiteSpace: 'pre-line' }}><strong>Official instructions:</strong> {a.info.instruction}</p>}
                    <p><strong>{g.title}</strong></p>
                    <ul>{g.steps.map(s => <li key={s}>{s}</li>)}</ul>
                    <p className="h-muted">{GUIDANCE_NOTE}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {moreUrgent > 0 && <p className="h-more"><Link href="/crisis"><strong>{moreUrgent} more urgent official warnings in Crisis Mode</strong></Link></p>}
      <p className="h-more"><Link href="/map">See all {visible.length.toLocaleString()} on the map</Link> · <Link href="/crisis">as plain text</Link></p>
    </>
  );
}
