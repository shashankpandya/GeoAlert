import type { Authority } from '@/types/cap-normalized';

export const AUTHORITY_LABEL: Record<Authority, string> = {
  official: 'Official',
  observational: 'Science observation — not a warning',
  community: 'Community report — unverified',
};

/** Official and community differ by words, border style and fill, not by colour alone. */
export function SourceBadge({ authority }: { authority: Authority }) {
  return (
    <span style={{
      display: 'inline-block', padding: '1px 8px', borderRadius: 'var(--radius-sm)', fontSize: '0.7rem', fontWeight: 700,
      background: authority === 'official' ? 'var(--surface-2)' : 'transparent',
      color: 'var(--text-primary)',
      border: authority === 'official' ? '2px solid var(--text-primary)' : authority === 'community' ? '2px dashed var(--text-muted)' : '1px solid var(--border)',
    }}>
      {AUTHORITY_LABEL[authority]}
    </span>
  );
}

export default SourceBadge;
