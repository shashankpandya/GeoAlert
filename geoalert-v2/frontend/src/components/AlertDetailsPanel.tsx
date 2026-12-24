'use client';

import React, { useEffect, useRef, useCallback, useState } from 'react';
import type { CapAlert } from '@/types/cap-normalized';
import { SEVERITY_LABEL, isProtected } from '@/config/safety-invariants';
import { absoluteTime, alertTiming, viewerTimeZone } from '@/lib/time-format';
import { SeverityMark } from './SeverityMark';
import { SourceBadge } from './SourceBadge';
import { FreshnessIndicator } from './FreshnessIndicator';

interface AlertDetailsPanelProps {
  alert: CapAlert | null;
  onClose: () => void;
  offlineMode?: boolean;
}

const NOTE: Partial<Record<CapAlert['feed'], string>> = {
  usgs: 'Reported by the USGS from seismograph data. Magnitudes can be revised. For safety instructions, follow your local authorities.',
  eonet: 'An ongoing natural event tracked by NASA — not an emergency warning. For safety instructions, follow your local authorities.',
  gdacs: 'An automated impact estimate from GDACS. For safety instructions, follow your local authorities.',
};

const box = { fontSize: '0.82rem', marginBottom: 14, padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' } as const;
const term = { fontWeight: 600, color: 'var(--text-muted)' } as const;

export function AlertDetailsPanel({ alert, onClose, offlineMode = false }: AlertDetailsPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const alertId = alert?.id;

  // Remember what had focus (the alert card / map) and put it back on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => { opener?.focus?.(); };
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
      'button:not([disabled]),[href],summary,input,select,textarea,[tabindex]:not([tabindex="-1"])'
    );
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey) { if (document.activeElement === first) { e.preventDefault(); last?.focus(); } }
    else { if (document.activeElement === last) { e.preventDefault(); first?.focus(); } }
  }, [onClose]);

  if (!alert) return null;
  const tz = viewerTimeZone();
  const { info, area } = alert;
  const color = `var(--sev-${alert.severity === 'Unknown' ? 'unrated' : alert.severity.toLowerCase()}, var(--border-strong))`;

  const handleShare = async () => {
    const text = [
      `${SEVERITY_LABEL[alert.severity]} — ${info.event}`,
      area.areaDesc && `Area: ${area.areaDesc}`,
      info.instruction && `Instructions from ${alert.sender}: ${info.instruction}`,
      alertTiming(alert.sent, alert.expires, tz),
      `Source: ${alert.sender} ${alert.sourceUrl}`,
    ].filter(Boolean).join('\n');
    try {
      if (navigator.share) { await navigator.share({ title: info.event, text }); return; }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* user cancelled */ }
  };

  const handleDownload = () => {
    const file = area.geometry ? { type: 'Feature', geometry: area.geometry, properties: alert } : alert;
    const u = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = u;
    a.download = `alert-${alert.identifier.replace(/[^\w.-]+/g, '_')}.${area.geometry ? 'geojson' : 'json'}`;
    a.click();
    URL.revokeObjectURL(u);
  };

  return (
    <>
      <div className="ga-panel-backdrop" aria-hidden="true" onClick={onClose} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="adp-headline" onKeyDown={handleKey} className="ga-panel">
        <div style={{ padding: '18px 20px 14px', borderLeft: `6px solid ${color}`, borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: '0.82rem' }}>
              <SeverityMark severity={alert.severity} />
              <SourceBadge authority={alert.authority} />
            </div>
            <button ref={closeRef} onClick={onClose} className="ga-btn ga-btn-ghost ga-btn-sm" style={{ flexShrink: 0 }}>Close<span className="sr-only"> alert details</span></button>
          </div>
          <h2 id="adp-headline" lang={info.language} style={{ fontFamily: 'var(--font-serif), Georgia, serif', fontSize: '1.4rem', fontWeight: 600, marginTop: 8, lineHeight: 1.25 }}>
            {info.event}
          </h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 6 }}>
            <FreshnessIndicator sent={alert.sent} expires={alert.expires} stale={alert.stale} />
          </p>
        </div>

        <div style={{ padding: 20, flex: 1, overflowY: 'auto' }}>
          {offlineMode && <p role="status" style={{ ...box, background: 'var(--sev-moderate-bg)', color: 'var(--sev-moderate-text)' }}>Offline — this saved copy may be out of date.</p>}
          {alert.stale && <p role="note" style={{ ...box, background: 'var(--stale-bg)', color: 'var(--stale-color)' }}>The source could not be refreshed recently. Check it for the latest status.</p>}
          {NOTE[alert.feed] && <p role="note" style={{ ...box, background: 'var(--accent-subtle)' }}>{NOTE[alert.feed]}</p>}
          {isProtected(alert) && <p role="note" style={{ ...box, border: '2px solid var(--sev-extreme)', fontWeight: 700 }}>Priority official warning. It is always listed first.</p>}

          {info.headline && info.headline !== info.event && <p lang={info.language} style={{ fontSize: '0.95rem', marginBottom: 18, lineHeight: 1.6 }}>{info.headline}</p>}

          {info.instruction && (
            <section aria-labelledby="adp-todo" style={{ marginBottom: 20, padding: '14px 16px', background: 'var(--accent-subtle)', borderRadius: 'var(--radius-sm)', borderLeft: '4px solid var(--accent)' }}>
              <h3 id="adp-todo" className="ga-panel-section-title">Instructions from {alert.sender}</h3>
              <p lang={info.language} style={{ fontSize: '0.95rem', fontWeight: 500, lineHeight: 1.6, whiteSpace: 'pre-line' }}>{info.instruction}</p>
            </section>
          )}

          {info.description && info.description !== info.headline && (
            <section aria-labelledby="adp-desc" style={{ marginBottom: 20 }}>
              <h3 id="adp-desc" className="ga-panel-section-title">Details</h3>
              <p lang={info.language} style={{ fontSize: '0.88rem', lineHeight: 1.65, whiteSpace: 'pre-line' }}>{info.description}</p>
            </section>
          )}

          {alert.otherInfo.map((o, i) => (
            <details key={`${o.language}-${i}`} style={{ marginBottom: 12 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem' }}>Same alert in {o.language}</summary>
              <div lang={o.language} style={{ fontSize: '0.88rem', lineHeight: 1.65, whiteSpace: 'pre-line', marginTop: 6 }}>
                {[o.headline, o.description, o.instruction].filter(Boolean).join('\n\n')}
              </div>
            </details>
          ))}

          {area.areaDesc && (
            <section aria-labelledby="adp-areas" style={{ marginBottom: 20 }}>
              <h3 id="adp-areas" className="ga-panel-section-title">Area</h3>
              <p style={{ fontSize: '0.88rem', lineHeight: 1.5 }}>{area.areaDesc}</p>
              {!area.geometry && <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>The source published no map shape.</p>}
            </section>
          )}

          <section aria-labelledby="adp-time" style={{ marginBottom: 20 }}>
            <h3 id="adp-time" className="ga-panel-section-title">Timing and certainty</h3>
            <dl style={{ fontSize: '0.88rem', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px' }}>
              <dt style={term}>Sent</dt><dd><time dateTime={alert.sent}>{absoluteTime(alert.sent, tz)}</time></dd>
              {alert.onset && <><dt style={term}>Onset</dt><dd><time dateTime={alert.onset}>{absoluteTime(alert.onset, tz)}</time></dd></>}
              <dt style={term}>Expires</dt><dd>{alert.expires ? <time dateTime={alert.expires}>{absoluteTime(alert.expires, tz)}</time> : 'Not stated by the source'}</dd>
              <dt style={term}>Urgency</dt><dd>{alert.urgency}</dd>
              <dt style={term}>Certainty</dt><dd>{alert.certainty}</dd>
              <dt style={term}>Message</dt><dd>{alert.msgType}</dd>
            </dl>
          </section>

          <section aria-labelledby="adp-source">
            <h3 id="adp-source" className="ga-panel-section-title">Source</h3>
            <p style={{ fontSize: '0.88rem', marginBottom: 6 }}><strong>{alert.sender}</strong></p>
            {/^https?:\/\//.test(alert.sourceUrl) && (
              <a href={alert.sourceUrl} target="_blank" rel="noopener noreferrer">
                Open original source<span className="sr-only"> (opens in a new tab)</span> ↗
              </a>
            )}
          </section>
        </div>

        <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', display: 'flex', gap: 8, flexShrink: 0, background: 'var(--surface-2)' }}>
          <button onClick={handleShare} className="ga-btn ga-btn-soft" style={{ flex: 1 }} aria-live="polite">{copied ? 'Copied' : 'Share'}</button>
          <button onClick={handleDownload} className="ga-btn ga-btn-ghost" style={{ flex: 1 }} aria-label="Download alert data">Download</button>
        </div>
      </div>
    </>
  );
}

export default AlertDetailsPanel;
