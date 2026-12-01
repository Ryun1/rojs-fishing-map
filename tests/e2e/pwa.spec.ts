import { expect, test, type Page } from '@playwright/test';
import { SPOTS } from '../../src/engine/data';
import { fixtureFor, mockNetwork } from './fixtures';

/* The installed app: offline use through the generated service worker, the upgrade from the legacy app, and the manifest. */

const RATED = /^(Good|Fair|Poor|Unsafe)$/;
const firstBadge = (page: Page) => page.locator('.cards .card .badge').first();
const strip = (s: string): string => s.replace(/["']/g, '');

/** Same-origin requests that failed or came back 4xx/5xx; cross-origin ones (the forecast APIs) are expected to fail offline. */
function watchFailures(page: Page, origin: string): string[] {
  const failed: string[] = [];
  page.on('requestfailed', r => { if (r.url().startsWith(origin)) failed.push(`${r.url()} ${r.failure()?.errorText}`); });
  page.on('response', r => { if (r.url().startsWith(origin) && r.status() >= 400) failed.push(`${r.url()} ${r.status()}`); });
  return failed;
}

test.describe('pwa', () => {
  test.use({ serviceWorkers: 'allow' });

  test('after one load online, an offline reload renders Home from the saved forecast, fonts and all', async ({ page, context, baseURL }) => {
    await mockNetwork(context, 'mid');
    await page.goto('./');
    await expect(page.locator('#status')).toContainText('Forecast');
    await expect(firstBadge(page)).toHaveText(RATED);
    /* autoUpdate claims the page as soon as the worker activates, which follows the precache. */
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15000 }).toBe(true);

    const failed = watchFailures(page, new URL(baseURL!).origin);
    await context.setOffline(true);
    await page.reload();
    await expect(firstBadge(page)).toHaveText(RATED);
    await expect(page.locator('.cards .card')).toHaveCount(SPOTS.length - 1);
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family));
    expect(fonts.map(strip)).toEqual(expect.arrayContaining(['Barlow Condensed', 'IBM Plex Sans']));
    expect(failed).toEqual([]);
  });

  test('the manifest link resolves to the Pico Fishing Forecast manifest, and its icons load', async ({ page, context, request }) => {
    await mockNetwork(context, 'offline');
    await page.goto('./');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const url = new URL(href!, page.url());
    const res = await request.get(url.href);
    expect(res.ok()).toBe(true);
    const m = await res.json() as { id?: string; name: string; short_name: string; start_url: string; scope: string; display: string; icons: { src: string }[] };
    /* No id, as in the legacy manifest, so the computed id is the resolved start_url, ./index.html: the legacy app's
       identity, and installed copies update in place. */
    expect(m).not.toHaveProperty('id');
    expect(m).toMatchObject({ name: 'Pico Fishing Forecast', short_name: 'Pico Fish', start_url: './index.html', scope: './', display: 'standalone' });
    expect(new URL(m.start_url, url).pathname).toBe(new URL('index.html', url).pathname);
    expect(m.icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of m.icons) expect((await request.get(new URL(icon.src, url).href)).ok(), icon.src).toBe(true);
  });
});

test.describe('upgrade from the legacy app', () => {
  test('a phone with the v41 cache and saved forecast: the old cache goes, and Home rates spots from the saved forecast', async ({ page }) => {
    /* What the legacy app (sw.js pico-fc-v41) leaves behind: its cache, and the forecast in the same localStorage key and
       shape. Seeded from a blank page on the same origin and awaited, so it is all there before the app boots. */
    const live = JSON.stringify({ ...fixtureFor('mid'), at: Date.now() - 3600000 });
    await page.route('**/seed.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>seed</title>' }));
    await page.goto('./seed.html');
    const seeded = await page.evaluate(async v => {
      localStorage.setItem('pico-live-v1', v);
      const c = await caches.open('pico-fc-v41');
      await c.put('index.html', new Response('<!doctype html><title>legacy</title>'));
      return caches.keys();
    }, live);
    expect(seeded).toContain('pico-fc-v41');
    /* Boot starts a background load when online; hold every Open-Meteo request unanswered, so the ratings can only come
       from the saved forecast. */
    const answered: string[] = [];
    page.on('response', r => { if (r.url().includes('open-meteo.com')) answered.push(r.url()); });
    await page.route(/open-meteo\.com/, () => new Promise<void>(() => {}));
    await page.route('https://api.ipma.pt/**', r => r.fulfill({ json: [] }));
    await page.goto('./');

    await expect(firstBadge(page)).toHaveText(RATED);
    await expect(page.locator('.cards .card')).toHaveCount(SPOTS.length - 1);
    expect(answered).toEqual([]);
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('pico-fc-')))).toEqual([]);
  });
});
