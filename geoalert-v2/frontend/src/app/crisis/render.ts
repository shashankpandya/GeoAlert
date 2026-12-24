/**
 * Builds the whole Crisis Mode document as one string. The size limit is enforced here:
 * protected warnings are never dropped (they continue on further pages), everything else is cut first.
 */
import type { CapAlert, CapAlertsResponse, CapSeverity } from '@/types/cap-normalized';
import { SEVERITY_LABEL, SEVERITY_RANK, URGENCY_RANK, isEvacuation, isExpired, isProtected, safetyOrder } from '@/config/safety-invariants';
import { SEVERITY_SHAPE } from '@/components/SeverityMark';
import { EMERGENCY_NUMBERS, GUIDANCE_NOTE, HOTLINES, getGuidance } from '@/lib/guidance';
import { compactGeometry } from '@/lib/geo';
import { alertTiming } from '@/lib/time-format';
import { BOOT, CSS, SCRIPT } from './assets';

export const MAX_BYTES = 100_000;
const LIMIT = 96_000;          // leaves headroom under MAX_BYTES
const OTHER_RESERVE = 18_000;  // page 1 keeps this much for non-protected entries
const MAX_OTHER = 30;          // per section

const bytes = (s: string) => new TextEncoder().encode(s).length;
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : '');

const CLASS: Record<CapSeverity, string> = { Extreme: 'sx', Severe: 'sv', Moderate: 'sm', Minor: 'sn', Unknown: 'su' };
const AUTHORITY = { official: 'Official', observational: 'Observed event, not a warning', community: 'Community report, unverified' };

type Form = 'full' | 'compact';

function geoAttr(a: CapAlert, small: boolean): string {
  const c = compactGeometry(a.area.geometry, small ? 0 : 24);
  if (!c) return '';
  const g = c.geometry as GeoJSON.Geometry;
  const coords = g.type === 'Point' || g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : null;
  return coords ? ` data-g="${esc(JSON.stringify(coords))}"${c.approx ? ' data-a="1"' : ''}` : '';
}

// Building a date formatter is slow and many alerts share the same times.
const timings = new Map<string, string>();
function timing(sent: string, expires: string | null, now: number): string {
  const key = `${sent}|${expires}|${Math.floor(now / 60000)}`;
  let text = timings.get(key);
  if (!text) {
    if (timings.size > 5000) timings.clear();
    timings.set(key, text = alertTiming(sent, expires, 'Asia/Kolkata', now));
  }
  return text;
}

function card(a: CapAlert, i: number, form: Form, now: number): string {
  const full = form === 'full';
  const t = (s: string, n: number) => esc(full ? s : clip(s, n));
  const g = getGuidance(`${a.info.event} ${a.category}`);
  const url = safeUrl(a.sourceUrl);
  // Official instructions are printed word for word or not at all, never shortened.
  const showInstruction = a.info.instruction && (full || (isEvacuation(a) && a.info.instruction.length <= 4000));
  const others = full ? a.otherInfo.filter(o => o.headline || o.instruction).map(o =>
    `<details lang="${esc(o.language)}"><summary>${esc(o.language)}</summary><p>${esc(o.headline)}</p><p class="pre">${esc(o.instruction)}</p></details>`).join('') : '';
  return `<li class="c ${CLASS[a.severity]}" id="a${i}" data-n="${esc(clip(a.info.event, 80))}"${geoAttr(a, !full)}>`
    + `<h3>${t(a.info.event, 120)}</h3>`
    + `<p><b class="sev"><svg class="i" aria-hidden="true"><use href="#${CLASS[a.severity]}"/></svg>${SEVERITY_LABEL[a.severity]}</b> · ${AUTHORITY[a.authority]} · ${esc(clip(a.sender, 80))}${a.stale ? ' · <strong>may be out of date</strong>' : ''}</p>`
    + (full && a.info.headline ? `<p>${esc(a.info.headline)}</p>` : '')
    + (showInstruction ? `<div class="do"><strong>What to do (official)</strong>\n${esc(a.info.instruction)}</div>` : '')
    + (!showInstruction && a.info.instruction ? `<p><strong>Has official instructions: read them at the source.</strong></p>` : '')
    + others
    + `<p class="s">${t(a.area.areaDesc || 'Area not specified', 120)}</p>`
    + `<p class="s"><time data-s="${esc(a.sent)}" data-e="${esc(a.expires ?? '')}">${esc(timing(a.sent, a.expires, now))}</time>`
    + (url && url.length < 600 ? ` · <a href="${esc(url)}" rel="noopener noreferrer">Source</a>` : '')
    + (full && g.id !== 'general' && !a.info.instruction ? ` · <a href="#g-${g.id}">Safety tips</a>` : '')
    + `</p></li>`;
}

const score = (a: CapAlert) => SEVERITY_RANK[a.severity] * 1e13 + URGENCY_RANK[a.urgency] * 1e12 + Date.parse(a.sent) / 1e3;

export function renderCrisis(data: CapAlertsResponse | null, opts: { region?: 'india'; page?: number; now?: number } = {}): string {
  const now = opts.now ?? Date.now();
  const india = opts.region === 'india';
  const active = safetyOrder((data?.alerts ?? []).filter(a => a.msgType !== 'Cancel' && a.msgType !== 'Ack' && !isExpired(a, now)), score);
  const protectedList = active.filter(isProtected);

  // Split protected warnings into pages that each fit the budget.
  const pages: string[][] = [[]];
  let used = 0;
  protectedList.forEach((a, i) => {
    const room = LIMIT - 30_000 - OTHER_RESERVE;
    // Full cards while there is space, then one compact entry per warning.
    let html = used < room * 0.7 ? card(a, i, 'full', now) : '';
    if (!html || used + bytes(html) > room * 0.7) html = card(a, i, 'compact', now);
    if (used + bytes(html) > room && pages[pages.length - 1].length) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(html); used += bytes(html);
  });
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1) || 1), pages.length);

  const feeds = data?.feeds ?? [];
  const bad = feeds.filter(f => f.state === 'down' || f.state === 'stale');
  const allFailed = !data || (feeds.length > 0 && feeds.every(f => f.state === 'down'));

  const hot = HOTLINES.map(h => `<li><span>${esc(h.region)}:</span> ${h.numbers.map(n => `<a href="tel:${n.number}">${n.number}<span class="s"> ${esc(n.label)}</span></a>`).join(' ')}</li>`).join('');
  const nav = [['/', 'Home'], ['/crisis', 'Crisis'], ['/map', 'Map'], ['/status', 'Status'], ['/privacy', 'Privacy']]
    .map(([href, label]) => `<li><a href="${href}"${href === '/crisis' ? ' aria-current="page"' : ''}>${label}</a></li>`).join('');
  const symbols = (Object.keys(CLASS) as CapSeverity[]).map(s => `<symbol id="${CLASS[s]}" viewBox="0 0 16 16"><path d="${SEVERITY_SHAPE[s]}"/></symbol>`).join('');

  const head = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>Crisis Mode: active alerts | GeoAlert</title><meta name="description" content="Text-first emergency alerts from official sources.">`
    + `<link rel="manifest" href="/manifest.json"><link rel="icon" href="/icon-192.png"><style>${CSS}</style><script>${BOOT}</script></head>`
    + `<body data-made="${esc(data?.generatedAt ?? new Date(now).toISOString())}"${india ? ' data-region="india"' : ''}>`
    + `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${symbols}</svg>`
    + `<a class="skip" href="#main">Skip to alerts</a><nav aria-label="Main"><ul>${nav}</ul></nav>`
    + `<aside class="hot" aria-label="Emergency numbers"><ul><li><strong>In danger? Call now.</strong></li>${hot}</ul></aside>`
    + `<main id="main" tabindex="-1"><h1>Crisis Mode</h1>`
    + `<p class="s">Text-only alerts. Generated ${esc(alertTiming(data?.generatedAt ?? new Date(now).toISOString(), null, 'Asia/Kolkata', now))}. `
    + (india ? `Showing India. <a href="/crisis">Show all regions</a>` : `Showing all regions. <a href="/crisis?region=india">India only</a>`) + `</p>`
    + `<div id="old" class="warn" role="status" hidden><span id="oldt"></span> <a href="${india ? '/crisis?region=india' : '/crisis'}">Reload</a></div>`;

  const status = !data || allFailed
    ? `<div class="warn" role="alert"><strong>Live alerts are unavailable.</strong> The alert sources could not be reached. This does not mean there are no warnings: check radio, TV and local authorities.</div>`
    : bad.length
      ? `<div class="warn" role="alert"><strong>Some sources are not up to date:</strong> ${bad.map(f => `${esc(f.name)} (${f.state === 'down' ? 'unreachable' : 'stale'})`).join(', ')}. Warnings may be missing. <a href="/status">Status</a></div>`
      : '';

  const tools = `<div class="row js-only"><button type="button" id="loc">Use my location</button><button type="button" id="forget" hidden>Forget my location</button>`
    + `<button type="button" id="save">Save alerts on this device</button><button type="button" id="view">Show saved</button>`
    + `<details id="disp"><summary>Display</summary><div class="row" role="group" aria-label="Text size">${[100, 125, 150, 200].map(s => `<button type="button" data-ts="${s}">${s}%</button>`).join('')}</div>`
    + `<div class="row"><label><input type="checkbox" id="hc"> High contrast</label><label><input type="checkbox" id="rm"> Reduce motion</label><label><input type="checkbox" id="dk"> Dark</label></div></details></div>`
    + `<p class="s js-only">Your location is rounded to about 1 km, checked on this device and never sent anywhere.</p>`
    + `<p id="msg" role="status"></p><div id="near" role="status"></div><div id="saved"></div>`;

  const pager = pages.length > 1
    ? `<p class="warn"><strong>${protectedList.length} urgent official warnings, page ${page} of ${pages.length}.</strong> ${pages.map((_, i) => i + 1 === page ? `<b>${i + 1}</b>` : `<a href="/crisis?${india ? 'region=india&amp;' : ''}p=${i + 1}">${i + 1}</a>`).join(' ')}</p>`
    : '';
  const urgent = pages[page - 1].length
    ? `<section aria-labelledby="u-h"><h2 id="u-h">Urgent official warnings (${protectedList.length})</h2>${pager}<ol class="l">${pages[page - 1].join('')}</ol>${pager}</section>`
    : '';

  const foot = `<details><summary>Emergency numbers, other countries</summary><ul>${EMERGENCY_NUMBERS.map(e => `<li><strong>${esc(e.number)}</strong>: ${esc(e.region)}${e.note ? ` (${esc(e.note)})` : ''}</li>`).join('')}</ul></details>`;
  const tail = (tips: string, note: string) => `${note}${tips}${foot}<p class="s">GeoAlert repeats what its sources publish and can be behind. Follow local officials.</p></main><script>${SCRIPT}</script><script src="/sw-register.js" defer></script></body></html>`;

  // Everything else fills what is left of the budget.
  let budget = LIMIT - bytes(head + status + tools + urgent + tail('', '')) - 7_000; // headings and safety tips
  let index = protectedList.length;
  let left = 0;
  const hazards = new Map<string, ReturnType<typeof getGuidance>>();
  const note = (a: CapAlert) => { const g = getGuidance(`${a.info.event} ${a.category}`); if (g.id !== 'general') hazards.set(g.id, g); };
  protectedList.forEach(note);

  const section = (id: string, title: string, list: CapAlert[], cls = '') => {
    if (!list.length) return '';
    const items: string[] = [];
    for (const a of list) {
      const html = items.length < MAX_OTHER ? card(a, index, 'full', now) : '';
      if (!html || bytes(html) > budget) { left++; continue; }
      budget -= bytes(html); index++; items.push(html); note(a);
    }
    if (!items.length) return '';
    return `<section aria-labelledby="${id}"${cls}><h2 id="${id}">${title} (${list.length})</h2><ol class="l">${items.join('')}</ol></section>`;
  };

  const rest = page === 1 ? active.filter(a => !isProtected(a)) : [];
  const sections = section('o-h', 'Other official warnings', rest.filter(a => a.authority === 'official'))
    + section('e-h', 'Observed natural events, not warnings', rest.filter(a => a.authority === 'observational'))
    + section('c-h', 'Community reports, unverified', rest.filter(a => a.authority === 'community'), ' class="community"');

  const empty = !active.length && !allFailed
    ? `<p class="warn">${bad.length ? 'No alerts were received, but some sources failed, so this list is incomplete.' : 'Our sources list no active alerts right now.'} Conditions can change quickly.</p>`
    : '';
  const omitted = left + (data?.omitted ?? 0);
  const omittedNote = omitted > 0 ? `<p class="s">${omitted} lower-priority entries are left out to keep this page small. <a href="/map">See them on the map</a>.</p>` : '';

  let tips = '';
  for (const g of hazards.values()) {
    const html = `<details id="g-${g.id}"><summary>Safety tips: ${esc(g.title)}</summary><ul>${g.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ul></details>`;
    if (bytes(tips + html) < 5_500) tips += html;
  }
  if (tips) tips = `<h2>General safety tips</h2><p class="s">${esc(GUIDANCE_NOTE)}</p>${tips}`;

  return head + status + tools + urgent + sections + empty + tail(tips, omittedNote);
}
