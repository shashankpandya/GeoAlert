import React from 'react';
import type { MinimalAlert, Severity } from '@/types';
import { calculateFreshness } from '@/types';
import { timeAgo } from '@/lib/api';

export const SEV_LABEL: Record<Severity, string> = {
  extreme: 'Extreme', severe: 'Severe', moderate: 'Moderate', minor: 'Minor',
};

function expiresIn(iso: string): string {
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (isNaN(mins)) return '';
  if (mins <= 0) return 'Expired';
  if (mins < 60) return `Expires in ${mins} min`;
  const h = Math.floor(mins / 60);
  return h < 48 ? `Expires in ${h} h` : `Expires in ${Math.floor(h / 24)} d`;
}

/** Text-only alert card. Server-compatible (no hooks) so it ships ~0 JS on the crisis page. */
export function CrisisAlertCard({ a }: { a: MinimalAlert }) {
  const fresh = calculateFreshness(a.effective);
  const isOfficial = a.source === 'official';
  const freshColor = fresh === 'fresh' ? 'var(--fresh-color)' : fresh === 'aging' ? 'var(--aging-color)' : 'var(--stale-color)';
  const accent = `var(--sev-${a.severity})`;

  return (
    <article aria-labelledby={`h-${a.id}`} style={{
      background: 'var(--surface-1)', border: '1px solid var(--border)', borderLeft: `6px solid ${accent}`,
      borderRadius: 'var(--radius-md)', padding: '16px 20px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <span className={`ga-badge ga-badge-${a.severity}`} style={{ border: `1px solid ${accent}` }}>
          <span className="sr-only">Severity: </span>{SEV_LABEL[a.severity]}
        </span>
        <span style={{
          display: 'inline-flex', alignItems: 'center', padding: '2px 9px', borderRadius: 'var(--radius-full)',
          fontSize: '0.72rem', fontWeight: 700,
          background: isOfficial ? 'var(--sev-minor-bg)' : 'var(--surface-2)',
          color: isOfficial ? 'var(--sev-minor-text)' : 'var(--text-muted)',
          border: `1px solid ${isOfficial ? 'var(--sev-minor)' : 'var(--border)'}`,
        }}>
          <span className="sr-only">Source: </span>{isOfficial ? '✓ Official source' : 'Community report — unverified'}
        </span>
        <span style={{ marginLeft: 'auto', fontSize: '0.78rem', fontWeight: 600, color: freshColor }}>
          {timeAgo(a.effective)}{fresh === 'stale' ? ' · may be outdated' : ''}
        </span>
      </div>

      <h2 id={`h-${a.id}`} style={{ fontSize: '1.1rem', fontWeight: 800, marginBottom: 4, lineHeight: 1.3 }}>{a.event}</h2>
      <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: a.instruction ? 12 : 8 }}>{a.headline}</p>

      {a.instruction && (
        <div style={{ padding: '10px 14px', background: 'var(--accent-subtle)', borderRadius: 'var(--radius-sm)', borderLeft: '4px solid var(--accent)', marginBottom: 10 }}>
          <h3 style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent-text)', marginBottom: 4 }}>What to do</h3>
          <p style={{ fontSize: '0.95rem', lineHeight: 1.55, fontWeight: 500, whiteSpace: 'pre-line' }}>{a.instruction}</p>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        <span><span className="sr-only">Areas: </span>{a.areas?.length ? a.areas.join(', ') : 'Area not specified'}</span>
        <span>{expiresIn(a.expires)}</span>
      </div>
    </article>
  );
}
