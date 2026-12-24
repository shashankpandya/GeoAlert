'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { A11yToolbar } from './A11yToolbar';

function useApiStatus() {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const r = await fetch('/v1/health', { signal: AbortSignal.timeout(8000) });
        const ok = r.ok && (await r.json()).status !== 'down';
        if (mounted) setOnline(ok);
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

function IconMenu({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      {open ? <><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></> : <><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></>}
    </svg>
  );
}

// Primary destinations, ordered by how often people need them.
const NAV_LINKS = [
  { href: '/',        label: 'Home' },
  { href: '/map',     label: 'Live Map' },
  { href: '/status',  label: 'Status' },
  { href: '/privacy', label: 'Privacy' },
];
const CRISIS = { href: '/crisis', label: 'Crisis Mode' };

export function AppNav() {
  const pathname = usePathname();
  const apiOnline = useApiStatus();
  // Menu is open only for the page it was opened on, so navigating closes it without an effect.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const menuOpen = openFor === pathname;
  const setMenuOpen = (v: boolean | ((o: boolean) => boolean)) =>
    setOpenFor(prev => ((typeof v === 'function' ? v(prev === pathname) : v) ? pathname : null));
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const isActive = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href + '/'));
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
          <span>GeoAlert</span>
        </Link>

        {/* Desktop links */}
        <div className="ga-nav-desktop">
          {NAV_LINKS.map(({ href, label }) => (
            <Link key={href} href={href} className="ga-nav-link" aria-current={isActive(href) ? 'page' : undefined}>
              {label}
            </Link>
          ))}
        </div>

        <form action="/map" method="get" role="search" className="ga-nav-search ga-nav-hide-md">
          <label htmlFor="nav-q" className="sr-only">Search a place or event on the map</label>
          <input id="nav-q" name="q" type="search" placeholder="Search a place or event" autoComplete="off" />
        </form>

        <div className="ga-nav-end">
          {/* Always-reachable emergency shortcut — visible on every screen size */}
          {/* A plain link: Crisis Mode is its own small document, not part of this app bundle */}
          <a href={CRISIS.href} className="ga-nav-link ga-nav-crisis">
            {CRISIS.label}
          </a>

          <Link
            href="/status"
            className="ga-nav-hide-sm"
            aria-label={`Alert service ${apiLabel} — open system status`}
            title={apiOnline ? 'Alert service online' : apiOnline === false ? 'Alert service unreachable' : 'Checking alert service…'}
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
          <Link href="/" className="ga-menu-item" aria-current={pathname === '/' ? 'page' : undefined}>Home</Link>
          <Link href="/map" className="ga-menu-item" aria-current={isActive('/map') ? 'page' : undefined}>Live Map</Link>
          <a href="/crisis" className="ga-menu-item crisis">Crisis Mode — text only</a>
          <Link href="/status" className="ga-menu-item" aria-current={isActive('/status') ? 'page' : undefined}>System status</Link>
          <Link href="/privacy" className="ga-menu-item" aria-current={isActive('/privacy') ? 'page' : undefined}>Privacy &amp; data</Link>
          <a href="/classic/" className="ga-menu-item">Classic Earth Pulse (v1)</a>
          <div style={{ padding: '10px 12px 0', fontSize: '0.78rem', color: 'var(--text-muted)' }} role="status">
            Alert service: <strong>{apiLabel}</strong>
          </div>
        </div>
      )}
    </>
  );
}
