import type { AccessibilityPreferences } from '@/types';

export const A11Y_STORAGE_KEY = 'geoalert-a11y-prefs';

export const DEFAULT_A11Y_PREFS: AccessibilityPreferences = {
  highContrast: false,
  textScale: 100,
  screenReaderOptimized: false,
  reducedMotion: false,
};

export function loadA11yPrefs(): AccessibilityPreferences {
  try {
    const raw = localStorage.getItem(A11Y_STORAGE_KEY);
    if (raw) {
      const merged = { ...DEFAULT_A11Y_PREFS, ...JSON.parse(raw) };
      // older versions allowed 300/400 — clamp to the supported range
      if (![100, 125, 150, 200].includes(merged.textScale)) merged.textScale = 200;
      return merged;
    }
  } catch {}
  return DEFAULT_A11Y_PREFS;
}

/** Apply preferences to <html> as data-attributes / CSS variables consumed by globals.css. */
export function applyA11yPrefs(p: AccessibilityPreferences) {
  const html = document.documentElement;
  html.style.setProperty('--text-scale', String(p.textScale / 100));
  if (p.highContrast) html.setAttribute('data-contrast', 'high'); else html.removeAttribute('data-contrast');
  if (p.reducedMotion) html.setAttribute('data-motion', 'reduce'); else html.removeAttribute('data-motion');
  if (p.screenReaderOptimized) html.setAttribute('data-sr', 'true'); else html.removeAttribute('data-sr');
}

export function saveA11yPrefs(p: AccessibilityPreferences) {
  try { localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(p)); } catch {}
  applyA11yPrefs(p);
}
