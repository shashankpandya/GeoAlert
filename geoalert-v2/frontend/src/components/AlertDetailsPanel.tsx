'use client';

import React, { useEffect, useRef, useCallback, useState } from 'react';
import { Alert, Severity } from '@/types';
import { calculateFreshness } from '@/types';
import { timeAgo } from '@/lib/api';

interface AlertDetailsPanelProps {
  alert: Alert | null;
  onClose: () => void;
  offlineMode?: boolean;
  /** @deprecated focus is now restored to whichever element opened the panel */
  triggerRef?: React.RefObject<HTMLElement | null>;
}

const SEV_LABEL: Record<Severity, string> = {
  extreme: 'Extreme', severe: 'Severe', moderate: 'Moderate', minor: 'Minor',
};

const FRESH: Record<string, { label: string; symbol: string; color: string; hint: string }> = {
  fresh: { label: 'Current', symbol: '✓', color: 'var(--fresh-color)', hint: 'Issued within the last hour' },
  aging: { label: 'Aging',   symbol: '!', color: 'var(--aging-color)', hint: 'Issued 1–2 hours ago — check the source for updates' },
  stale: { label: 'Stale',   symbol: '✕', color: 'var(--stale-color)', hint: 'Issued over 2 hours ago — information may be outdated' },
};

function fmt(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export function AlertDetailsPanel({ alert, onClose, offlineMode = false }: AlertDetailsPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [copied, setCopied] = useState(false);
  const alertId = alert?.id;

  // Remember what had focus (the alert card / map) and put it back on close.
  useEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null;
    return () => { openerRef.current?.focus?.(); };
  }, []);

  useEffect(() => { if (alertId) closeRef.current?.focus(); }, [alertId]);

  // Lock background scroll while the dialog is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const handleKey = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const focusable = panelRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]),[href],input,select,textarea,[tabindex]:not([tabindex="-1"])'
    );
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey) { if (document.activeElement === first) { e.preventDefault(); last?.focus(); } }
    else { if (document.activeElement === last) { e.preventDefault(); first?.focus(); } }
  }, [onClose]);

  if (!alert) return null;
  const isWorld = alert.origin === 'world';
  const fs = isWorld ? 'fresh' : calculateFreshness(alert.effective);
  const fd = FRESH[fs];
  const sevVar = isWorld ? 'var(--accent)' : `var(--sev-${alert.severity})`;
  const isOfficial = alert.source?.classification === 'official';
  const verification = alert.metadata?.verificationLevel;

  const shareText = [
    `${SEV_LABEL[alert.severity]} — ${alert.event}`,
    alert.areas?.length ? `Areas: ${alert.areas.join(', ')}` : '',
    alert.instruction ? `What to do: ${alert.instruction}` : '',
    alert.expires ? `Expires: ${fmt(alert.expires)}` : '',
  ].filter(Boolean).join('\n');

  const handleShare = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: alert.event, text: shareText }); return; }
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* user cancelled */ }
  };

  const handleDownload = () => {
    const b = new Blob([JSON.stringify(alert, null, 2)], { type: 'application/geo+json' });
    const u = URL.createObjectURL(b);
    const a = document.createElement('a'); a.href = u;
    a.download = `alert-${alert.id}.geojson`; a.click();
    URL.revokeObjectURL(u);
  };

  return (
    <>
      <div className="ga-panel-backdrop" aria-hidden="true" onClick={onClose} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="adp-headline" onKeyDown={handleKey} className="ga-panel">
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: `4px solid ${sevVar}`, background: isWorld ? 'var(--accent-subtle)' : `var(--sev-${alert.severity}-bg)`, flexShrink: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {!isWorld && <span className={`ga-badge ga-badge-${alert.severity}`} style={{ border: `1px solid ${sevVar}` }}>
                <span className="sr-only">Severity: </span>{SEV_LABEL[alert.severity]}
              </span>}
              <span title={fd.hint} style={{
                display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 10px',
                borderRadius: 'var(--radius-full)', fontSize: '0.72rem', fontWeight: 700,
                color: fd.color, border: `1px solid ${fd.color}`, background: 'var(--surface-1)',
              }}>
                {!isWorld && <span aria-hidden="true">{fd.symbol}</span>}
                {isWorld ? <>🌐 World event · seen {timeAgo(alert.effective)}</> : <><span className="sr-only">Freshness: </span>{fd.label} · {timeAgo(alert.effective)}</>}
              </span>
            </div>
            <button ref={closeRef} onClick={onClose} aria-label="Close alert details" className="ga-icon-btn" style={{ flexShrink: 0, background: 'var(--surface-1)' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <h2 id="adp-headline" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: 12, lineHeight: 1.25 }}>
            {alert.event}
          </h2>
        </div>

        {/* Body */}
        <div style={{ padding: 20, flex: 1, overflowY: 'auto' }}>
          {offlineMode && (
            <p role="status" style={{ fontSize: '0.82rem', color: 'var(--sev-moderate-text)', marginBottom: 14, padding: '8px 12px', background: 'var(--sev-moderate-bg)', border: '1px solid var(--sev-moderate)', borderRadius: 'var(--radius-sm)' }}>
              Offline — this data may be outdated.
            </p>
          )}
          {isWorld && (
            <p role="note" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 14, padding: '8px 12px', background: 'var(--accent-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
              This is an ongoing natural event tracked by NASA, not an emergency warning. For safety instructions follow your local authorities.
            </p>
          )}
          {fs === 'stale' && !isWorld && (
            <p role="note" style={{ fontSize: '0.82rem', color: 'var(--stale-color)', marginBottom: 14, padding: '8px 12px', background: 'var(--stale-bg)', border: '1px solid var(--stale-color)', borderRadius: 'var(--radius-sm)' }}>
              This alert was issued over 2 hours ago. Check the official source for the latest status.
            </p>
          )}

          <p style={{ fontSize: '0.95rem', color: 'var(--text-secondary)', marginBottom: 18, lineHeight: 1.6 }}>{alert.headline}</p>

          {alert.instruction && (
            <section aria-labelledby="adp-todo" style={{ marginBottom: 20, padding: '14px 16px', background: 'var(--accent-subtle)', borderRadius: 'var(--radius-sm)', borderLeft: '4px solid var(--accent)' }}>
              <h3 id="adp-todo" className="ga-panel-section-title" style={{ color: 'var(--accent-text)' }}>What to do</h3>
              <p style={{ fontSize: '0.95rem', fontWeight: 500, lineHeight: 1.6, whiteSpace: 'pre-line' }}>{alert.instruction}</p>
            </section>
          )}

          {alert.description && alert.description !== alert.headline && (
            <section aria-labelledby="adp-desc" style={{ marginBottom: 20 }}>
              <h3 id="adp-desc" className="ga-panel-section-title">Details</h3>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.65, whiteSpace: 'pre-line' }}>{alert.description}</p>
            </section>
          )}

          {alert.areas?.length > 0 && (
            <section aria-labelledby="adp-areas" style={{ marginBottom: 20 }}>
              <h3 id="adp-areas" className="ga-panel-section-title">{isWorld ? 'Category' : 'Affected areas'}</h3>
              <ul style={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {alert.areas.map((area, i) => (
                  <li key={i} style={{ fontSize: '0.82rem', padding: '3px 10px', borderRadius: 'var(--radius-full)', background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>{area}</li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="adp-time" style={{ marginBottom: 20 }}>
            <h3 id="adp-time" className="ga-panel-section-title">Timing</h3>
            <dl style={{ fontSize: '0.88rem', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px' }}>
              <dt style={{ fontWeight: 600, color: 'var(--text-muted)' }}>{isWorld ? 'Last observed' : 'Issued'}</dt>
              <dd><time dateTime={alert.effective}>{fmt(alert.effective)}</time></dd>
              {alert.expires && <><dt style={{ fontWeight: 600, color: 'var(--text-muted)' }}>Expires</dt>
              <dd><time dateTime={alert.expires}>{fmt(alert.expires)}</time></dd></>}
            </dl>
          </section>

          {alert.source && (
            <section aria-labelledby="adp-source">
              <h3 id="adp-source" className="ga-panel-section-title">Source</h3>
              <div style={{ fontSize: '0.88rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong>{alert.source.displayName}</strong>
                  <span style={{
                    fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--radius-full)',
                    background: isOfficial ? 'var(--sev-minor-bg)' : 'var(--surface-2)',
                    color: isOfficial ? 'var(--sev-minor-text)' : 'var(--text-muted)',
                    border: `1px solid ${isOfficial ? 'var(--sev-minor)' : 'var(--border)'}`,
                  }}>
                    {isWorld ? 'NASA — natural event monitoring' : isOfficial ? '✓ Official source' : 'Community source — unverified'}
                  </span>
                  {verification && verification !== 'verified' && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>({verification})</span>
                  )}
                </div>
                {alert.source.url && /^https?:\/\//.test(alert.source.url) && (
                  <a href={alert.source.url} target="_blank" rel="noopener noreferrer" style={{ wordBreak: 'break-all' }}>
                    Open original source<span className="sr-only"> (opens in a new tab)</span> ↗
                  </a>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Footer actions */}
        <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', display: 'flex', gap: 8, flexShrink: 0, background: 'var(--surface-2)' }}>
          <button onClick={handleShare} className="ga-btn ga-btn-soft" style={{ flex: 1 }} aria-live="polite">
            {copied ? '✓ Copied' : 'Share'}
          </button>
          <button onClick={handleDownload} className="ga-btn ga-btn-ghost" style={{ flex: 1 }} aria-label="Download alert as GeoJSON">Download</button>
          <button onClick={onClose} className="ga-btn ga-btn-primary" style={{ flex: 1 }}>Close</button>
        </div>
      </div>
    </>
  );
}

export default AlertDetailsPanel;
