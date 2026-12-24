import { getAlerts } from '@/lib/ingest';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(request: Request) {
  const region = new URL(request.url).searchParams.get('region') === 'india' ? 'india' : 'world';
  const body = await getAlerts({ region });
  // With no feed reachable an empty list would read as "no danger", so report an error instead.
  const nothing = body.feeds.every(f => !f.lastSuccessAt);
  const healthy = body.feeds.every(f => f.state === 'ok' || f.state === 'empty');
  return Response.json(body, {
    status: nothing ? 503 : 200,
    headers: {
      'Cache-Control': nothing ? 'no-store' : `public, max-age=0, s-maxage=${healthy ? 60 : 15}, stale-while-revalidate=120`,
    },
  });
}
