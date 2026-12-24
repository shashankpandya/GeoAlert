import { alertTiming, viewerTimeZone } from '@/lib/time-format';

/** Relative age plus the absolute time and zone, with a plain-word flag when the data is stale. */
export function FreshnessIndicator({ sent, expires, stale }: { sent: string; expires: string | null; stale: boolean }) {
  return (
    <span>
      <time dateTime={expires ?? sent}>{alertTiming(sent, expires, viewerTimeZone())}</time>
      {stale && <strong style={{ color: 'var(--stale-color)' }}> · Stale data</strong>}
    </span>
  );
}

export default FreshnessIndicator;
