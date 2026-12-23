'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Alert } from '@/types';
import { fetchAlerts, SEVERITY_ORDER, timeAgo } from '@/lib/api';

/** Home-page preview of the most severe live alerts. Never shows fabricated data. */
export function LiveAlertPreview() {
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchAlerts(50, 12000)
      .then(a => { if (alive) setAlerts(a); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  const top = (alerts ?? [])
    .slice()
    .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
    .slice(0, 4);

  return (
    <section aria-labelledby="live-preview-h" style={{
      background: 'var(--surface-1)', border: '1px solid var(--border)',
      borderRadius: 'var(--radius-lg)', overflow: 'hidden', boxShadow: 'var(--shadow-lg)',
    }}>
      <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surface-2)' }}>
        <h2 id="live-preview-h" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.88rem', fontWeight: 700 }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: failed ? 'var(--status-offline)' : 'var(--status-online)', boxShadow: failed ? 'none' : '0 0 0 3px rgba(22,163,74,.18)' }} />
          Live alerts
        </h2>
        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', background: 'var(--surface-3)', padding: '2px 10px', borderRadius: 'var(--radius-full)' }}>
          {alerts ? `${alerts.length} active` : failed ? 'unavailable' : 'loading…'}
        </span>
      </div>

      <div style={{ padding: 8, minHeight: 200 }} aria-live="polite" aria-busy={!alerts && !failed}>
        {!alerts && !failed && [1, 2, 3].map(i => <div key={i} className="ga-skeleton" style={{ height: 58, marginBottom: 6 }} />)}

        {failed && (
          <div style={{ padding: '28px 18px', textAlign: 'center' }}>
            <p style={{ fontWeight: 700, marginBottom: 6 }}>Live preview unavailable</p>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 14 }}>
              The alert service may be waking up. You can still open Crisis Mode, which retries and can show alerts saved on your device.
            </p>
            <Link href="/crisis" className="ga-btn ga-btn-danger ga-btn-sm">Open Crisis Mode</Link>
          </div>
        )}

        {alerts && top.length === 0 && (
          <div style={{ padding: '28px 18px', textAlign: 'center' }}>
            <p style={{ fontWeight: 700, marginBottom: 6 }}>No active alerts right now</p>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>Nothing is currently reported by our sources. We check every 2 minutes.</p>
          </div>
        )}

        {top.length > 0 && (
          <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {top.map(a => (
              <li key={a.id}>
                <Link href="/map" className={`sev-border-${a.severity}`} style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)', background: 'var(--surface-1)', border: '1px solid var(--border)',
                  color: 'var(--text-primary)', minHeight: 'unset',
                }}>
                  <span className={`ga-badge ga-badge-${a.severity}`} style={{ flexShrink: 0 }}>{a.severity}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: '0.88rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.event}</span>
                    <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.areas?.[0] ?? 'Area not specified'}</span>
                  </span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', flexShrink: 0 }}>{timeAgo(a.effective as string)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Most severe first · official sources marked</span>
        <Link href="/map" style={{ fontSize: '0.82rem', fontWeight: 700 }}>Open full map →</Link>
      </div>
    </section>
  );
}
