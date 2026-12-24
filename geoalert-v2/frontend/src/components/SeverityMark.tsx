/** Severity shown three ways: colour, shape and words. Shapes differ so colour is never needed. */
import { SEVERITY_LABEL } from '@/config/safety-invariants';
import type { CapSeverity } from '@/types/cap-normalized';

export const SEVERITY_SHAPE: Record<CapSeverity, string> = {
  Extreme: 'M5 1h6l4 4v6l-4 4H5l-4-4V5z',   // octagon
  Severe: 'M8 1l7 13H1z',                    // triangle
  Moderate: 'M8 1l7 7-7 7-7-7z',             // diamond
  Minor: 'M8 2a6 6 0 100 12A6 6 0 008 2z',   // circle
  Unknown: 'M2 2h12v12H2z',                  // square
};

const VAR: Record<CapSeverity, string> = {
  Extreme: 'extreme', Severe: 'severe', Moderate: 'moderate', Minor: 'minor', Unknown: 'unrated',
};

export function SeverityMark({ severity }: { severity: CapSeverity }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, color: `var(--sev-${VAR[severity]}-text, currentColor)` }}>
      <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d={SEVERITY_SHAPE[severity]} fill="currentColor" />
      </svg>
      <span className="sr-only">Severity: </span>{SEVERITY_LABEL[severity]}
    </span>
  );
}
