/** Crisis Mode: one small HTML document that works without JavaScript and on 2G. */
import { getAlerts } from '@/lib/ingest';
import type { CapAlertsResponse } from '@/types/cap-normalized';
import { renderCrisis } from './render';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const region = q.get('region') === 'india' ? 'india' as const : undefined;
  let data: CapAlertsResponse | null = null;
  try { data = await getAlerts({ region }); } catch (e) { console.error('[crisis] alerts unavailable', e); }
  return new Response(renderCrisis(data, { region, page: Number(q.get('p')) || 1 }), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': data ? 'public, s-maxage=30, stale-while-revalidate=60' : 'no-store',
    },
  });
}
