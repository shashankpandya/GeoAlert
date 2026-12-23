'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { A11yToolbar } from './A11yToolbar';
import { API_BASE } from '@/lib/api';

function useApiStatus() {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const r = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(3000) });
        if (mounted) setOnline(r.ok);
      } catch {
        if (mounted) setOnline(false);
      }
    };
    check();
    const iv = setInterval(check, 30000);
    return () => { mounted = false; clearInterval(iv); };
  }, []);
  return online;
}

// Clean SVG icons — no emoji
function IconMap() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/>
      <line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>
    </svg>
  );
}
function IconAlert() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
      <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
    </svg>
  );
}
function IconSettings() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3"/>
      <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>
    </svg>
  );
}
function IconGlobe() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10"/>
      <line x1="2" y1="12" x2="22" y2="12"/>
      <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
    </svg>
  );
}

function IconHome() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1h-5v-7H9v7H4a1 1 0 01-1-1z"/>
    </svg>
  );
}
function IconLock() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>
    </svg>
  );
}
function IconMenu({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      {open ? <><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></> : <><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></>}
    </svg>
  );
}

// Primary destinations, ordered by how often people need them.
const NAV_LINKS = [
  { href: '/map',     label: 'Live Map',  Icon: IconMap },
  { href: '/status',   label: 'Status',    Icon: IconSettings },
];
const CRISIS = { href: '/crisis', label: 'Crisis Mode', Icon: IconAlert };

export function AppNav() {
  const pathname = usePathname();
  const apiOnline = useApiStatus();
  // Menu is open only for the page it was opened on, so navigating closes it without an effect.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const menuOpen = openFor === pathname;
  const setMenuOpen = (v: boolean | ((o: boolean) => boolean)) =>
    setOpenFor(prev => ((typeof v === 'function' ? v(prev === pathname) : v) ? pathname : null));
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');
  const apiLabel = apiOnline === null ? 'checking' : apiOnline ? 'online' : 'offline';

  // Close the mobile menu on Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpenFor(null); menuBtnRef.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <>
      <nav className="ga-nav" aria-label="Main navigation">
        <Link
          href="/"
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            fontWeight: 800, fontSize: '1rem',
            color: 'var(--text-primary)', textDecoration: 'none',
            letterSpacing: '-0.03em', marginRight: 8, flexShrink: 0,
          }}
          aria-label="GeoAlert home"
          aria-current={pathname === '/' ? 'page' : undefined}
        >
          <span style={{ color: 'var(--accent)', display: 'flex' }}><IconGlobe /></span>
          <span>GeoAlert</span>
        </Link>

        {/* Desktop links */}
        <div className="ga-nav-desktop">
          {NAV_LINKS.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="ga-nav-link" aria-current={isActive(href) ? 'page' : undefined}>
              <Icon />{label}
            </Link>
          ))}
        </div>

        <form action="/map" method="get" role="search" className="ga-nav-search ga-nav-hide-md">
          <label htmlFor="nav-q" className="sr-only">Search a place or event on the map</label>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/></svg>
          <input id="nav-q" name="q" type="search" placeholder="Search a place or event" autoComplete="off" />
        </form>

        <div className="ga-nav-end">
          {/* Always-reachable emergency shortcut — visible on every screen size */}
          <Link href={CRISIS.href} className="ga-nav-link ga-nav-crisis" aria-current={isActive(CRISIS.href) ? 'page' : undefined}>
            <CRISIS.Icon />{CRISIS.label}
          </Link>

          <Link
            href="/status"
            className="ga-nav-hide-sm"
            aria-label={`Alert service ${apiLabel} — open system status`}
            title={apiOnline ? `Alert service online — ${API_BASE}` : apiOnline === false ? 'Alert service unreachable — showing cached data where possible' : 'Checking alert service…'}
            style={{
              display: 'flex', alignItems: 'center', gap: 5, textDecoration: 'none',
              fontSize: '0.72rem', fontWeight: 600, flexShrink: 0,
              color: apiOnline === null ? 'var(--text-muted)' : apiOnline ? 'var(--status-online)' : 'var(--status-offline)',
              padding: '0 9px', height: 28, borderRadius: 'var(--radius-full)',
              background: 'var(--surface-2)', border: '1px solid var(--border)',
            }}
          >
            <span aria-hidden="true" style={{
              width: 7, height: 7, borderRadius: '50%',
              background: apiOnline === null ? 'var(--text-subtle)' : apiOnline ? 'var(--status-online)' : 'var(--status-offline)',
            }} />
            <span>Service {apiLabel}</span>
          </Link>

          <A11yToolbar />

          <button
            ref={menuBtnRef}
            type="button"
            className="ga-icon-btn ga-nav-menu-btn"
            aria-expanded={menuOpen}
            aria-controls="ga-mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen(o => !o)}
          >
            <IconMenu open={menuOpen} />
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div id="ga-mobile-menu" className="ga-mobile-menu">
          <form action="/map" method="get" role="search" className="ga-nav-search" style={{ margin: '4px 4px 8px', display: 'flex' }}>
            <label htmlFor="menu-q" className="sr-only">Search a place or event on the map</label>
            <input id="menu-q" name="q" type="search" placeholder="Search a place or event" autoComplete="off" />
          </form>
          <Link href="/" className="ga-menu-item" aria-current={pathname === '/' ? 'page' : undefined}><IconHome />Home</Link>
          <Link href="/map" className="ga-menu-item" aria-current={isActive('/map') ? 'page' : undefined}><IconMap />Live Map</Link>
          <Link href="/crisis" className="ga-menu-item crisis" aria-current={isActive('/crisis') ? 'page' : undefined}><IconAlert />Crisis Mode — text only</Link>
          <Link href="/status" className="ga-menu-item" aria-current={isActive('/status') ? 'page' : undefined}><IconSettings />System status</Link>
          <Link href="/privacy" className="ga-menu-item" aria-current={isActive('/privacy') ? 'page' : undefined}><IconLock />Privacy &amp; data</Link>
          <a href="/classic/" className="ga-menu-item"><IconGlobe />Classic Earth Pulse (v1)</a>
          <div style={{ padding: '10px 12px 0', fontSize: '0.78rem', color: 'var(--text-muted)' }} role="status">
            Alert service: <strong>{apiLabel}</strong>
          </div>
        </div>
      )}
    </>
  );
}
