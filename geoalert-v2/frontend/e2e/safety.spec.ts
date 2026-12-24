import { expect, test, type BrowserContext, type Request } from '@playwright/test';

const PRECISE = { latitude: 28.613912, longitude: 77.209023 };
// Precise values and their ~1 km roundings.
const SECRETS = ['28.613912', '77.209023', '28.6139', '77.209', '28.61', '77.21'];
const SHOTS = process.env.E2E_SHOTS;

async function record(context: BrowserContext) {
  const requests: Request[] = [];
  context.on('request', r => requests.push(r));
  return async () => {
    const leaks: string[] = [];
    for (const r of requests) {
      const headers = Object.entries(await r.allHeaders().catch(() => ({})));
      const sent = `${r.url()} ${r.postData() ?? ''} ${headers.map(([, v]) => v).join(' ')}`;
      if (SECRETS.some(s => sent.includes(s))) leaks.push(r.url());
    }
    return { leaks, hosts: [...new Set(requests.map(r => new URL(r.url()).host))].sort(), count: requests.length };
  };
}

test('crisis mode: location is used on the device and never sent', async ({ browser }) => {
  const context = await browser.newContext({ geolocation: PRECISE, permissions: ['geolocation'] });
  const report = await record(context);
  const page = await context.newPage();
  await page.goto('/crisis');
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.locator('#near')).toContainText(/alert area|listed alert/i);
  await page.getByRole('button', { name: 'Save alerts on this device' }).click();
  await expect(page.locator('#msg')).toContainText(/Saved|Nothing to save/, { timeout: 30_000 });
  await page.reload();
  await expect(page.locator('#near')).toContainText(/listed alert/i);
  const { leaks, hosts } = await report();
  expect(leaks).toEqual([]);
  expect(hosts).toEqual(['localhost:3461']);
  expect((await context.cookies()).length).toBe(0);
  expect(page.url()).not.toContain('28.6');
  await context.close();
});

test('map: granted location appears in no request, and only this site and OSM tiles are contacted', async ({ browser }) => {
  const context = await browser.newContext({ geolocation: PRECISE, permissions: ['geolocation'] });
  const report = await record(context);
  const page = await context.newPage();
  await page.goto('/map');
  await expect(page.getByText(/priority warning/)).toBeVisible({ timeout: 40_000 });
  const locate = page.locator('.maplibregl-ctrl-geolocate');
  await expect(locate).toBeVisible({ timeout: 40_000 });
  await page.waitForTimeout(6000);
  const zooms: number[] = [];
  page.on('request', r => { const z = r.url().match(/tile\.openstreetmap\.org\/(\d+)\//); if (z) zooms.push(Number(z[1])); });
  await locate.click();
  await page.waitForTimeout(6000);
  // Located: the view moved in, but no further than a district-sized zoom.
  expect(Math.max(...zooms)).toBeGreaterThan(6);
  expect(Math.max(...zooms)).toBeLessThanOrEqual(11);
  const { leaks, hosts } = await report();
  console.log('map hosts:', hosts.join(', '), '| max tile zoom after locating:', Math.max(...zooms));
  expect(leaks).toEqual([]);
  expect(hosts.filter(h => h !== 'localhost:3461' && h !== 'tile.openstreetmap.org')).toEqual([]);
  expect(page.url()).not.toContain('28.6');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/map.png` });
  await context.close();
});

test('crisis payload stays under 100 KB', async ({ request }) => {
  for (const path of ['/crisis', '/crisis?region=india', '/crisis?p=2']) {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    const size = (await res.body()).length;
    console.log(path, size, 'bytes uncompressed');
    expect(size).toBeLessThan(100_000);
  }
});

test('a feed that is down is named, not silently dropped', async ({ page }) => {
  await page.goto('http://localhost:3462/crisis');
  await expect(page.getByRole('alert').filter({ hasText: 'not up to date' })).toContainText(/SACHET/i);
  await page.goto('http://localhost:3462/status');
  await expect(page.getByRole('row', { name: /SACHET/i })).toContainText('Unreachable', { timeout: 30_000 });
});

for (const path of ['/', '/crisis', '/status', '/privacy', '/map']) {
  // 320 CSS px is the width of a 1280px window at 400% zoom.
  test(`reflows at 320px: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(path);
    await page.waitForTimeout(6000);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/w320-${path.slice(1) || 'home'}.png` });
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

test('crisis mode reloads offline with a dated banner', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/crisis');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForTimeout(2000);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('h1')).toHaveText('Crisis Mode');
  await expect(page.locator('[data-offline-copy]')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/offline-crisis.png` });
  await context.close();
});

test('desktop screenshots and no page errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(`${page.url()}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${page.url()}: ${m.text()}`); });
  for (const path of ['/', '/crisis', '/status', '/privacy']) {
    await page.goto(path);
    await page.waitForTimeout(7000);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/d-${path.slice(1) || 'home'}.png` });
  }
  expect(errors.filter(e => !e.includes('tile.openstreetmap'))).toEqual([]);
});
