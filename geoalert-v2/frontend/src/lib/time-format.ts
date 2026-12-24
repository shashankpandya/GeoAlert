/**
 * Every timestamp is shown with a relative age and an absolute time with its zone,
 * e.g. "12m ago · Expires 09:16 IST / 03:46 UTC".
 */

export function relativeAge(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'time unknown';
  const mins = Math.round((now - t) / 60000);
  const span = (m: number) => (m < 60 ? `${m}m` : m < 2880 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`);
  if (mins === 0) return 'just now';
  return mins > 0 ? `${span(mins)} ago` : `in ${span(-mins)}`;
}

/** Zone names Intl reports only as "GMT+5:30" but readers know by abbreviation. */
const ABBR: Record<string, string> = { 'Asia/Kolkata': 'IST', 'Asia/Calcutta': 'IST', 'UTC': 'UTC' };

function clock(t: number, timeZone: string, withDate: boolean): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    ...(withDate ? { day: 'numeric', month: 'short' } : {}),
  }).formatToParts(t);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  const zone = ABBR[timeZone] ?? get('timeZoneName');
  const date = withDate ? `${get('day')} ${get('month')}, ` : '';
  return `${date}${get('hour')}:${get('minute')} ${zone}`;
}

const dayIn = (t: number, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(t);

/** "09:16 IST / 03:46 UTC"; adds the date when it is not today. */
export function absoluteTime(iso: string, timeZone = 'Asia/Kolkata', now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'time unknown';
  const local = clock(t, timeZone, dayIn(t, timeZone) !== dayIn(now, timeZone));
  if (timeZone === 'UTC') return local;
  return `${local} / ${clock(t, 'UTC', dayIn(t, 'UTC') !== dayIn(t, timeZone))}`;
}

/** "12m ago · Expires 09:16 IST / 03:46 UTC" */
export function alertTiming(sent: string, expires: string | null, timeZone = 'Asia/Kolkata', now = Date.now()): string {
  const age = relativeAge(sent, now);
  if (!expires) return `${age} · Issued ${absoluteTime(sent, timeZone, now)}`;
  const verb = Date.parse(expires) <= now ? 'Expired' : 'Expires';
  return `${age} · ${verb} ${absoluteTime(expires, timeZone, now)}`;
}

/** The viewer's own zone in the browser; IST on the server. */
export function viewerTimeZone(): string {
  if (typeof window === 'undefined') return 'Asia/Kolkata';
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}
