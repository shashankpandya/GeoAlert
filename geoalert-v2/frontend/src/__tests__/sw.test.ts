import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const ORIGIN = 'https://geo.test';
type Reply = () => Promise<Response>;

function load() {
  const stores = new Map<string, Map<string, Response>>();
  const key = (k: Request | string) => new URL(typeof k === 'string' ? k : k.url, ORIGIN).href;
  const caches = {
    open: async (n: string) => {
      const m = stores.get(n) ?? stores.set(n, new Map()).get(n)!;
      return { put: async (k: Request | string, v: Response) => void m.set(key(k), v) };
    },
    match: async (k: Request | string, o: { cacheName: string }) => stores.get(o.cacheName)?.get(key(k))?.clone(),
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
  };
  const handlers: Record<string, (e: unknown) => void> = {};
  const messages: { type: string }[] = [];
  const net: { reply: Reply } = { reply: async () => new Response('') };
  const client = { postMessage: (m: { type: string }) => messages.push(m) };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: { location: { origin: ORIGIN }, addEventListener: (t: string, f: (e: unknown) => void) => { handlers[t] = f; }, clients: { get: async () => client, matchAll: async () => [client] } },
    caches, fetch: () => net.reply(), Response, Headers, URL, setTimeout, clearTimeout,
  });
  async function get(path: string, mode = 'cors') {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    handlers.fetch({ request: { url: ORIGIN + path, method: 'GET', mode }, clientId: 'c', resultingClientId: 'c', respondWith: (p: Promise<Response>) => { answer = p; }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    const res = await answer;
    await Promise.all(waits);
    return res;
  }
  return { get, net, messages };
}

const down: Reply = async () => { throw new TypeError('offline'); };

describe('service worker', () => {
  it('prefers the network for alerts and marks the saved copy when offline', async () => {
    const sw = load();
    sw.net.reply = async () => new Response('{"n":1}');
    expect((await sw.get('/api/alerts'))!.headers.get('x-geoalert-offline')).toBeNull();
    sw.net.reply = async () => new Response('{"n":2}');
    expect(await (await sw.get('/api/alerts'))!.text()).toBe('{"n":2}');

    sw.net.reply = down;
    const res = (await sw.get('/api/alerts'))!;
    expect(await res.text()).toBe('{"n":2}');
    expect(Date.parse(res.headers.get('x-geoalert-offline')!)).toBeGreaterThan(0);
    expect(sw.messages.at(-1)?.type).toBe('geoalert:offline-copy');
  });

  it('also falls back when the server answers with a 5xx', async () => {
    const sw = load();
    sw.net.reply = async () => new Response('good');
    await sw.get('/v1/health');
    sw.net.reply = async () => new Response('bad', { status: 503 });
    expect(await (await sw.get('/v1/health'))!.text()).toBe('good');
  });

  it('writes an offline banner into the saved crisis page', async () => {
    const sw = load();
    sw.net.reply = async () => new Response('<html><body class="x"><h1>Crisis</h1></body></html>', { headers: { 'content-type': 'text/html' } });
    await sw.get('/crisis', 'navigate');
    sw.net.reply = down;
    const html = await (await sw.get('/crisis', 'navigate'))!.text();
    expect(html).toMatch(/<body class="x"><div role="alert" data-offline-copy="\d{4}-/);
  }, 10000);

  it('leaves other sites alone', async () => {
    const sw = load();
    expect(await sw.get('/admin', 'navigate')).toBeUndefined();
  });
});
