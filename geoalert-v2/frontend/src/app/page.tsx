import Link from 'next/link';
import type { Metadata } from 'next';
import { LiveAlertPreview } from '@/components/LiveAlertPreview';

export const metadata: Metadata = {
  title: 'GeoAlert — Real-time Emergency Alerts',
  description: 'Safety-first crisis response platform with official source verification, offline resilience, and WCAG 2.2 AA accessibility.',
};

// Proper SVG icons for feature cards — no emoji, no abbreviations
const FEATURE_ICONS = {
  verified: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
      <polyline points="9 12 11 14 15 10"/>
    </svg>
  ),
  realtime: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <polyline points="12 6 12 12 16 14"/>
    </svg>
  ),
  offline: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81a19.79 19.79 0 01-3.07-8.63A2 2 0 012 1h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 8.91a16 16 0 006.18 6.18l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/>
    </svg>
  ),
  accessible: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <line x1="12" y1="8" x2="12" y2="12"/>
      <line x1="12" y1="16" x2="12.01" y2="16"/>
    </svg>
  ),
  privacy: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
      <path d="M7 11V7a5 5 0 0110 0v4"/>
    </svg>
  ),
  crisis: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
    </svg>
  ),
} as const;

const FEATURES = [
  { iconKey: 'verified'   as const, title: 'Verified Sources',   desc: 'NWS, FEMA, and .gov feeds are tagged Official. Community sources are always clearly marked.' },
  { iconKey: 'realtime'   as const, title: 'Real-Time Updates',  desc: 'Alerts refresh every 2 minutes. Severity, freshness, and expiry are always current.' },
  { iconKey: 'offline'    as const, title: 'Works Offline',      desc: 'Service Worker + IndexedDB. Download a region and stay informed without internet.' },
  { iconKey: 'accessible' as const, title: 'Fully Accessible',   desc: 'Built to WCAG 2.2 AA: keyboard and screen-reader friendly, adjustable text size, high contrast and reduced motion.' },
  { iconKey: 'privacy'    as const, title: 'Privacy First',      desc: 'Location stays on your device. Coordinates rounded to ±1km, never logged.' },
  { iconKey: 'crisis'     as const, title: 'Crisis Mode',        desc: 'A lightweight, text-only view that loads fast on poor connections when every second counts.' },
];

export default function Home() {
  return (
    <div style={{ background: 'var(--bg)', minHeight: 'calc(100vh - 56px)' }}>

      {/* ── HERO ─────────────────────────────────────── */}
      <section className="ga-container ga-hero" aria-labelledby="hero-h" style={{
        paddingTop: 'clamp(40px, 7vw, 88px)', paddingBottom: 'clamp(40px, 6vw, 72px)',
      }}>

        {/* Left: hero text */}
        <div>
          {/* Eyebrow pill */}
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            padding: '5px 14px', borderRadius: 'var(--radius-full)',
            background: 'var(--accent-subtle)',
            border: '1px solid color-mix(in srgb, var(--accent) 40%, transparent)',
            fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em',
            textTransform: 'uppercase', color: 'var(--accent-text)',
            marginBottom: 24,
          }}>
            <span style={{
              width: 6, height: 6, borderRadius: '50%',
              background: '#dc2626',
              animation: 'pulse-dot 2s ease infinite',
              display: 'inline-block', flexShrink: 0,
            }} />
            Emergency Alert Platform
          </div>

          <h1 id="hero-h" style={{
            fontSize: 'clamp(2.4rem, 5.5vw, 4rem)',
            fontWeight: 900, lineHeight: 1.05,
            letterSpacing: '-0.035em',
            color: 'var(--text-primary)',
            marginBottom: 20,
          }}>
            Know the danger.
            <br />
            <span style={{
              background: 'linear-gradient(120deg, var(--accent), #7c3aed 60%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}>
              Act immediately.
            </span>
          </h1>

          <p style={{
            fontSize: '1.1rem', color: 'var(--text-secondary)',
            lineHeight: 1.75, maxWidth: 480, marginBottom: 36,
          }}>
            Live emergency alerts from official sources — clearly marked, easy to read,
            and still available when your connection isn’t.
          </p>

          {/* CTA buttons */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 44 }}>
            <Link href="/map" className="ga-btn ga-btn-primary ga-btn-lg" style={{ gap: 8 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>
              Live Map
            </Link>
            <Link href="/crisis" className="ga-btn ga-btn-danger ga-btn-lg" style={{ gap: 8 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              Crisis Mode <span style={{ fontWeight: 500, opacity: .9 }}>(text only)</span>
            </Link>
          </div>

          {/* Metric row */}
          <div style={{
            display: 'flex', gap: 28, flexWrap: 'wrap',
            paddingTop: 24, borderTop: '1px solid var(--border)',
          }}>
            {[
              { n: 'Text-only', l: 'Crisis view' },
              { n: '2 min',  l: 'Refresh rate' },
              { n: 'WCAG 2.2',l: 'AA target' },
              { n: 'Offline',l: 'Capable' },
            ].map(m => (
              <div key={m.l}>
                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--accent)', letterSpacing: '-0.02em', lineHeight: 1.2 }}>{m.n}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{m.l}</div>
              </div>
            ))}
          </div>
        </div>

        <LiveAlertPreview />
      </section>

      {/* ── FEATURES ───────────────────────────────────── */}
      <section style={{
        borderTop: '1px solid var(--border)',
        background: 'var(--surface-1)',
        padding: 'clamp(40px, 6vw, 64px) 24px',
      }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 40 }}>
            <h2 style={{
              fontSize: 'clamp(1.4rem, 3vw, 2rem)', fontWeight: 800,
              letterSpacing: '-0.02em', color: 'var(--text-primary)', marginBottom: 10,
            }}>
              Built for the worst moments
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '1rem', maxWidth: 480, margin: '0 auto' }}>
              Six capabilities that matter when disaster strikes.
            </p>
          </div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
            gap: 16,
          }}>
            {FEATURES.map((f, i) => (
              <div key={i} className="ga-feature-card">
                <div style={{
                  width: 44, height: 44, borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-subtle)',
                  border: '1px solid color-mix(in srgb, var(--accent) 20%, transparent)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'var(--accent)',
                  marginBottom: 14, flexShrink: 0,
                }}>
                  {FEATURE_ICONS[f.iconKey]}
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)', marginBottom: 6 }}>
                  {f.title}
                </div>
                <div style={{ fontSize: '0.83rem', color: 'var(--text-muted)', lineHeight: 1.65 }}>
                  {f.desc}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA BAND ─────────────────────────────────── */}
      <section style={{
        background: 'linear-gradient(135deg, var(--accent) 0%, #7c3aed 100%)',
        padding: 'clamp(40px, 6vw, 56px) 24px',
      }}>
        <div style={{
          maxWidth: 700, margin: '0 auto', textAlign: 'center',
        }}>
          <h2 style={{
            fontSize: 'clamp(1.4rem, 3vw, 2rem)', fontWeight: 800,
            color: '#fff', letterSpacing: '-0.02em', marginBottom: 12,
          }}>
            Ready when you need it most
          </h2>
          <p style={{ color: 'rgba(255,255,255,.8)', fontSize: '1rem', marginBottom: 28 }}>
            Start with the interactive map, or go straight to Crisis Mode for a lightweight emergency view.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/map" style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '0 24px', height: 48, borderRadius: 'var(--radius-sm)',
              background: '#fff', color: '#1d4ed8',
              fontWeight: 700, fontSize: '0.95rem', textDecoration: 'none',
              minHeight: 'unset', transition: 'opacity 150ms',
            }}>
              Open Live Map
            </Link>
            <Link href="/crisis" style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '0 24px', height: 48, borderRadius: 'var(--radius-sm)',
              background: 'rgba(255,255,255,.15)', color: '#fff',
              border: '1px solid rgba(255,255,255,.3)',
              fontWeight: 700, fontSize: '0.95rem', textDecoration: 'none',
              minHeight: 'unset',
            }}>
              Crisis Mode
            </Link>
          </div>
        </div>
      </section>

    </div>
  );
}
