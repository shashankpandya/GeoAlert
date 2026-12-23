'use client';

import React, { createContext, useContext, useSyncExternalStore } from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  toggle: () => void;
  setTheme: (t: Theme) => void;
  mounted: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  toggle: () => {},
  setTheme: () => {},
  mounted: false,
});

const listeners = new Set<() => void>();
const subscribeTheme = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const noopSubscribe = () => () => {};

// The boot script in layout.tsx sets data-theme before first paint; read it from there.
function readTheme(): Theme {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  try {
    const stored = localStorage.getItem('ga-theme');
    if (stored === 'light' || stored === 'dark') return stored;
  } catch { /* storage blocked */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, (): Theme => 'dark');
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const setTheme = (next: Theme) => {
    try { localStorage.setItem('ga-theme', next); } catch { /* storage blocked */ }
    document.documentElement.setAttribute('data-theme', next);
    listeners.forEach(l => l());
  };
  const toggle = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  return (
    <ThemeContext.Provider value={{ theme, toggle, setTheme, mounted }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggle, mounted } = useTheme();

  // Don't render icon until mounted to avoid showing wrong state
  const icon = !mounted ? null : theme === 'dark' ? (
    // Sun icon — click to go light
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4"/>
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>
    </svg>
  ) : (
    // Moon icon — click to go dark
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
    </svg>
  );

  return (
    <button
      onClick={toggle}
      className={`ga-btn ga-btn-ghost ga-btn-sm ${className}`}
      aria-label={!mounted ? 'Toggle theme' : `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      title={!mounted ? 'Toggle theme' : `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      style={{ minWidth: 36, padding: '0 8px', color: 'var(--text-muted)' }}
    >
      {icon ?? <span style={{ width: 16, height: 16, display: 'inline-block' }} />}
    </button>
  );
}
