/** India Meteorological Department CAP RSS. Duplicates of SACHET relays are removed when feeds are merged. */
import type { CapAlert } from '@/types/cap-normalized';
import { conditionalFetch, pool } from '../http';
import { parseCap, parseXml } from '../cap-xml';
import { isRetained, latest, thinGeometry, toIso } from '../normalize';
import type { FeedAdapter, LoadContext, LoadResult } from './types';

export const IMD_RSS = 'https://cap-sources.s3.amazonaws.com/in-imd-en/rss.xml';

async function load({ deadline }: LoadContext): Promise<LoadResult> {
  const rss = await conditionalFetch(IMD_RSS);
  const channel = (parseXml(rss.body).rss as { channel?: Record<string, unknown> } | undefined)?.channel;
  if (!channel) throw new Error('not an RSS feed');
  const items = ([] as Record<string, unknown>[]).concat((channel.item as Record<string, unknown> | undefined) ?? []);
  const links = items.map(i => String(i.link ?? '')).filter(l => /^https:\/\/[^/]*(amazonaws\.com|imd\.gov\.in|ndma\.gov\.in)\//.test(l)).slice(0, 100);

  const fetchedAt = new Date().toISOString();
  const alerts: CapAlert[] = [];
  const superseded = new Set<string>();
  const skipped = await pool(links, 6, deadline, async link => {
    try {
      const { polygonUrl: _p, status, area, ...c } = parseCap((await conditionalFetch(link, { maxAgeMs: 10 * 60000, timeoutMs: 8000 })).body);
      if (c.msgType === 'Cancel' || c.msgType === 'Update') c.references.forEach(r => superseded.add(r));
      if (status !== 'Actual' || c.msgType === 'Cancel') return;
      if (!isRetained(c.expires)) return;
      alerts.push({
        ...c, area: { ...area, geometry: thinGeometry(area.geometry, 1200) },
        id: `imd:${c.identifier}`, feed: 'imd', authority: 'official', status: 'Actual',
        sourceUrl: link, fetchedAt, stale: false,
      });
    } catch { /* one bad file does not fail the feed */ }
  });

  return {
    alerts: alerts.filter(a => !superseded.has(a.identifier)),
    httpStatus: rss.status, etag: rss.etag, notModified: rss.notModified,
    lastPublishedAt: latest([toIso(String(channel.lastBuildDate ?? '')), ...items.map(i => toIso(String(i.pubDate ?? '')))]),
    partial: skipped > 0,
  };
}

export const imd: FeedAdapter = { id: 'imd', name: 'India Meteorological Department', url: IMD_RSS, ttlSec: 300, staleAfterSec: 1800, load };
