/** Alert and feed shapes live in cap-normalized.ts and feed-health.ts. */
export interface AccessibilityPreferences {
  highContrast: boolean;
  textScale: 100 | 125 | 150 | 200;
  screenReaderOptimized: boolean;
  reducedMotion: boolean;
}
