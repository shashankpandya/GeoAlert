import { getFeedHealth } from '@/lib/ingest';
import type { HealthResponse } from '@/types/feed-health';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET() {
  const feeds = await getFeedHealth();
  const good = feeds.filter(f => f.state === 'ok' || f.state === 'empty').length;
  const body: HealthResponse = {
    status: good === feeds.length ? 'ok' : feeds.some(f => f.lastSuccessAt) ? 'degraded' : 'down',
    generatedAt: new Date().toISOString(),
    feeds,
  };
  return Response.json(body, {
    headers: { 'Cache-Control': 'public, max-age=0, s-maxage=15', 'Access-Control-Allow-Origin': '*' },
  });
}
