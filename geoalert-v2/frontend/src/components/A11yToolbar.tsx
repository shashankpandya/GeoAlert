'use client';
import React, { useEffect, useId, useRef, useState } from 'react';
import type { AccessibilityPreferences } from '@/types';
import { applyA11yPrefs, DEFAULT_A11Y_PREFS, loadA11yPrefs, saveA11yPrefs } from '@/lib/a11y-prefs';
import { useTheme } from './ThemeProvider';

const SIZES = [100, 125, 150, 200] as const;

export function useA11yPreferences() {
  const [prefs, setPrefs] = useState<AccessibilityPreferences>(DEFAULT_A11Y_PREFS);
  useEffect(() => {
    const p = loadA11yPrefs();
    setPrefs(p); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage is client-only; hydrate after mount
    applyA11yPrefs(p);
  }, []);
  const update = (next: AccessibilityPreferences) => { setPrefs(next); saveA11yPrefs(next); };
  return { prefs, update };
}

/**
 * "Display & accessibility" popover: theme, text size, contrast, motion.
 * Preferences persist in localStorage and are applied to <html> (see globals.css).
 */
export function A11yToolbar({ inline = false }: { inline?: boolean }) {
  const { prefs, update } = useA11yPreferences();
  const { theme, setTheme, mounted } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open || inline) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    const onClick = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };
  }, [open, inline]);

  const body = (
    <div role={inline ? undefined : 'group'} aria-labelledby={titleId}>
      <h2 id={titleId} style={{ fontSize: '0.95rem', fontWeight: 800, marginBottom: 14 }}>Display &amp; accessibility</h2>

      <div style={{ marginBottom: 14 }}>
        <div className="ga-eyebrow" style={{ marginBottom: 6 }}>Theme</div>
        <div className="ga-seg" role="group" aria-label="Theme">
          {(['light', 'dark'] as const).map(t => (
            <button key={t} type="button" aria-pressed={mounted && theme === t} onClick={() => setTheme(t)}>
              {t === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 8 }}>
        <div className="ga-eyebrow" style={{ marginBottom: 6 }}>Text size</div>
        <div className="ga-seg" role="group" aria-label="Text size">
          {SIZES.map(s => (
            <button key={s} type="button" aria-pressed={prefs.textScale === s}
              onClick={() => update({ ...prefs, textScale: s })}
              style={{ fontSize: `${0.75 + (s - 100) / 400}rem` }}>
              {s}%
            </button>
          ))}
        </div>
      </div>

      <label className="ga-switch">
        <span>High contrast<small style={{ display: 'block', color: 'var(--text-muted)', fontWeight: 400, fontSize: '0.76rem' }}>Stronger text and borders</small></span>
        <input type="checkbox" checked={prefs.highContrast} onChange={e => update({ ...prefs, highContrast: e.target.checked })} />
      </label>
      <label className="ga-switch" style={{ borderTop: '1px solid var(--border)' }}>
        <span>Reduce motion<small style={{ display: 'block', color: 'var(--text-muted)', fontWeight: 400, fontSize: '0.76rem' }}>Stops animations and transitions</small></span>
        <input type="checkbox" checked={prefs.reducedMotion} onChange={e => update({ ...prefs, reducedMotion: e.target.checked })} />
      </label>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
        <button type="button" className="ga-btn ga-btn-ghost ga-btn-sm"
          onClick={() => update(DEFAULT_A11Y_PREFS)}>Reset</button>
        {!inline && <button type="button" className="ga-btn ga-btn-primary ga-btn-sm" onClick={() => { setOpen(false); btnRef.current?.focus(); }}>Done</button>}
      </div>
    </div>
  );

  if (inline) return body;

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <button
        ref={btnRef}
        type="button"
        className="ga-icon-btn"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Display and accessibility settings"
        title="Display & accessibility"
        onClick={() => setOpen(o => !o)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="4.5" r="2"/><path d="M5 8.5l7 1.5 7-1.5"/><path d="M12 10v5"/><path d="M9 21l3-6 3 6"/>
        </svg>
        <span className="ga-nav-hide-sm">Display</span>
      </button>
      {open && <div className="ga-popover" role="region" aria-label="Display and accessibility settings">{body}</div>}
    </div>
  );
}
export default A11yToolbar;
