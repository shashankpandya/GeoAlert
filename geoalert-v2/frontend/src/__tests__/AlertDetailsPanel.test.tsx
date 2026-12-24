import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AlertDetailsPanel } from '@/components/AlertDetailsPanel';
import type { CapAlert } from '@/types/cap-normalized';

const base: CapAlert = {
  id: 'eonet:1', identifier: '1', feed: 'eonet', authority: 'observational', sender: 'NASA EONET', sent: '2026-12-24T03:00:00Z',
  status: 'Actual', msgType: 'Alert', references: [], incidents: [], category: 'wildfires', urgency: 'Unknown', severity: 'Unknown',
  certainty: 'Observed', effective: '2026-12-24T03:00:00Z', onset: null, expires: null,
  info: { language: 'en', event: 'Wildfire', headline: 'Wildfire', description: '', instruction: '', response: [] },
  otherInfo: [], area: { areaDesc: 'Somewhere', geometry: null, geocodes: [] },
  sourceUrl: 'https://eonet.gsfc.nasa.gov', fetchedAt: '2026-12-24T03:05:00Z', stale: false,
};
const render = (a: CapAlert) => renderToStaticMarkup(<AlertDetailsPanel alert={a} onClose={() => {}} />);

describe('AlertDetailsPanel', () => {
  it('keeps unscored items Unrated and says they are not warnings', () => {
    const html = render(base);
    expect(html).toContain('Unrated');
    expect(html).toContain('not an emergency warning');
    expect(html).toContain('UTC');
  });

  it('shows official instructions unchanged and flags priority warnings', () => {
    const html = render({ ...base, feed: 'sachet', authority: 'official', sender: 'Kerala SDMA', severity: 'Extreme',
      info: { ...base.info, instruction: 'Move to higher ground now.' } });
    expect(html).toContain('Move to higher ground now.');
    expect(html).toContain('Instructions from Kerala SDMA');
    expect(html).toContain('Priority official warning');
  });
});
