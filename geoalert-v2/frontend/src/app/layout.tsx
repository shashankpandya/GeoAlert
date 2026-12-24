import React from 'react';
import Link from 'next/link';
import Script from 'next/script';
import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, Plus_Jakarta_Sans, Source_Serif_4 } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { AppNav } from '@/components/AppNav';
import { OfflineIndicator } from '@/components/OfflineIndicator';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const display = Plus_Jakarta_Sans({ variable: '--font-display', subsets: ['latin'], weight: ['600', '700', '800'] });
const serif = Source_Serif_4({ variable: '--font-serif', subsets: ['latin'], weight: ['500', '600', '700'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  manifest: '/manifest.json',
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
  title: { default: 'GeoAlert — Safety-first crisis alerts', template: '%s | GeoAlert' },
  description: 'Real-time emergency alert platform with offline support, official source verification, and WCAG 2.2 AA accessibility.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f5f1' },
    { media: '(prefers-color-scheme: dark)',  color: '#071318' },
  ],
};

// Blocking script — runs before first paint so theme + accessibility preferences never flash.
const bootScript = `
  (function() {
    var h = document.documentElement;
    h.classList.add('js');
    try {
      var stored = localStorage.getItem('ga-theme');
      var dark = stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches);
      h.setAttribute('data-theme', dark ? 'dark' : 'light');
    } catch (e) { h.setAttribute('data-theme', 'dark'); }
    try {
      var p = JSON.parse(localStorage.getItem('geoalert-a11y-prefs') || '{}');
      if ([100,125,150,200].indexOf(p.textScale) > -1) h.style.setProperty('--text-scale', String(p.textScale / 100));
      if (p.highContrast) h.setAttribute('data-contrast', 'high');
      if (p.reducedMotion) h.setAttribute('data-motion', 'reduce');
    } catch (e) {}
  })();
`;

function SiteFooter() {
  return (
    <footer className="ga-footer-site" style={{ borderTop: '1px solid var(--border)', background: 'var(--surface-1)' }}>
      <div className="ga-container" style={{
        padding: '20px 24px', display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', flexWrap: 'wrap', gap: 12,
        fontSize: '0.8rem', color: 'var(--text-muted)',
      }}>
        <span>GeoAlert · Safety-first emergency alerts. In immediate danger, call your local emergency number.</span>
        <nav aria-label="Footer" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: 'var(--text-muted)' }}>Home</Link>
          <Link href="/map" style={{ color: 'var(--text-muted)' }}>Live Map</Link>
          <Link href="/crisis" style={{ color: 'var(--text-muted)' }}>Crisis Mode</Link>
          <Link href="/status" style={{ color: 'var(--text-muted)' }}>Status</Link>
          <Link href="/privacy" style={{ color: 'var(--text-muted)' }}>Privacy</Link>
          <a href="/classic/" style={{ color: 'var(--text-muted)' }}>Classic (v1)</a>
        </nav>
      </div>
    </footer>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} ${serif.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        <ThemeProvider>
          <a href="#main-content" className="ga-skip">Skip to main content</a>
          <div id="alert-announcer" aria-live="polite" aria-atomic={false}
               aria-relevant="additions text" className="sr-only" />
          <AppNav />
          <OfflineIndicator />
          <main id="main-content" tabIndex={-1} style={{ outline: 'none' }}>
            {children}
          </main>
          <SiteFooter />
          <Script src="/sw-register.js" strategy="afterInteractive" />
        </ThemeProvider>
      </body>
    </html>
  );
}
