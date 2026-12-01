import { expect, test } from '@playwright/test';
import { SPOTS } from '../../src/engine/data';
import { createServer, type Server } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { mockNetwork } from './fixtures';

/* The real upgrade on a phone: the legacy app (tests/legacy/index.html with its own sw.js, pico-fc-v41) is installed
   under /rojs-fishing-map/ and its worker controls the page; then the site switches to the new build (dist/), as a
   GitHub Pages deploy does. Reloading (at most twice) must end on the new app, with the legacy cache gone. The server
   here is the test's own, so it can switch what it serves mid-test. */

const ROOT = path.resolve('.');
const BASE = '/rojs-fishing-map/';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff',
};

/** Where a path under the subpath comes from in the legacy app: the frozen page and worker, and the data, photos and
    icons, which are unchanged since (tests/legacy/sw.js and manifest.webmanifest are `git show 2690382:<file>`, the last legacy release with 13 spots). */
function legacyFile(rel: string): string | null {
  if (rel === '' || rel === 'index.html') return 'tests/legacy/index.html';
  if (rel === 'sw.js' || rel === 'manifest.webmanifest') return 'tests/legacy/' + rel;
  if (/^icon-(192|512)\.png$/.test(rel)) return 'public/' + rel;
  if (/^(data\/[\w-]+\.json|img\/[\w-]+\.jpg)$/.test(rel)) return rel;
  return null;
}

let mode: 'legacy' | 'new' = 'legacy';
let server: Server;
let origin = '';

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (!url.pathname.startsWith(BASE)) { res.writeHead(404); res.end(); return; }
    const rel = decodeURIComponent(url.pathname.slice(BASE.length));
    let file: string | null;
    if (mode === 'legacy') file = legacyFile(rel);
    else file = path.join('dist', rel || 'index.html');
    if (!file || file.includes('..')) { res.writeHead(404); res.end(); return; }
    try {
      const abs = path.join(ROOT, file);
      if ((await stat(abs)).isDirectory()) throw new Error('dir');
      const body = await readFile(abs);
      res.writeHead(200, { 'content-type': TYPES[path.extname(abs)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end();
    }
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
  const a = server.address();
  origin = 'http://127.0.0.1:' + (typeof a === 'object' && a ? a.port : 0);
});
test.afterAll(async () => { await new Promise(r => server.close(r)); });

test.use({ serviceWorkers: 'allow' });

test('a phone running the legacy app (its worker in control) ends up on the new app, with the legacy cache gone', async ({ page, context }) => {
  test.setTimeout(90000);
  await mockNetwork(context, 'mid');
  await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  mode = 'legacy';

  await page.goto(origin + BASE);
  await expect(page).toHaveTitle('Pico Fishing Forecast');
  /* The legacy page: its tab bar has a Seasons tab, which the new app does not. */
  await expect(page.locator('#t-seasons')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20000 }).toBe(true);
  await expect.poll(() => page.evaluate(async () => caches.keys()), { timeout: 20000 }).toContain('pico-fc-v41');
  const oldScript = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
  expect(oldScript).toBe(origin + BASE + 'sw.js');

  /* The deploy. */
  mode = 'new';

  /* The first reload is still answered by the legacy worker from its cache; it also checks sw.js, finds the new
     worker, which installs, skips waiting and claims the page. A second reload then gets the new app. */
  let reloads = 0;
  const isNew = () => page.locator('#app #panel').count();
  for (; reloads < 2; reloads++) {
    await page.reload();
    await page.waitForLoadState('load');
    if (await isNew()) break;
    /* Wait for the new worker to take over before trying again. */
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).some(k => k.startsWith('workbox-precache'))), { timeout: 20000 }).toBe(true);
    await expect.poll(() => page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return !!r && !!r.active && !r.installing && !r.waiting && r.active.state === 'activated';
    }), { timeout: 20000 }).toBe(true);
  }
  console.log(`legacy upgrade: new app after ${reloads + 1} reload(s)`);
  /* The new app's shell (#app, #panel), and none of the legacy page. */
  await expect(page.locator('#app #panel')).toHaveCount(1);
  await expect(page.locator('#t-seasons')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Pico Fishing Forecast' })).toBeVisible();
  await expect(page.locator('.cards .card')).toHaveCount(SPOTS.length - 1);
  await expect(page.locator('.cards .card .badge').first()).toHaveText(/^(Good|Fair|Poor|Unsafe)$/);
  /* The legacy cache is gone, and the page is controlled by the new worker (the same sw.js registration). */
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('pico-fc-')))).toEqual([]);
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(origin + BASE + 'sw.js');
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(1);
});
