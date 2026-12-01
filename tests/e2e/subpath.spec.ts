import { expect, test, type Page } from '@playwright/test';
import { SPOTS } from '../../src/engine/data';
import { freeze, mockNetwork } from './fixtures';

/* The build as GitHub Pages serves it, under /rojs-fishing-map/ (tests/e2e/serve-dist.mjs, the 'subpath' project).
   Anything requested outside the subpath is a 404 there, so an absolute URL in the build fails these tests. */

const RATED = /^(Good|Fair|Poor|Unsafe)$/;
const firstBadge = (page: Page) => page.locator('.cards .card .badge').first();
const strip = (s: string): string => s.replace(/["']/g, '');

test('under /rojs-fishing-map/: loads, routes, loads images and fonts, registers the worker there and works offline', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const failed: string[] = [];
  page.on('requestfailed', r => { if (r.url().startsWith(origin)) failed.push(`${r.url()} ${r.failure()?.errorText}`); });
  page.on('response', r => { if (r.url().startsWith(origin) && r.status() >= 400) failed.push(`${r.url()} ${r.status()}`); });
  await mockNetwork(context, 'mid');
  /* 09:00 in the Azores on 24 Nov, when the top card's best fish has a photo (white seabream). */
  await freeze(page, '2026-11-24T10:00:00Z');

  await page.goto('./');
  expect(new URL(page.url()).pathname).toBe('/rojs-fishing-map/');
  await expect(page.getByRole('heading', { name: 'Pico Fishing Forecast' })).toBeVisible();
  await expect(page.locator('#status')).toContainText('Forecast');
  await expect(firstBadge(page)).toHaveText(RATED);
  /* The photos load lazily, so bring one into view. */
  const photo = page.locator('.cards .card img').first();
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.complete ? i.naturalWidth : 0)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family));
  expect(fonts.map(strip)).toEqual(expect.arrayContaining(['Barlow Condensed', 'IBM Plex Sans']));

  /* A hash route, then a fresh load straight onto one. */
  await page.locator('.cards .card[data-spot="madalena"]').click();
  await expect(page.getByRole('heading', { level: 1, name: /^Madalena/ })).toBeVisible();
  await page.goto('./#/spot/madalena');
  await expect(page.getByRole('heading', { level: 1, name: /^Madalena/ })).toBeVisible();

  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(`${origin}/rojs-fishing-map/`);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15000 }).toBe(true);

  await context.setOffline(true);
  await page.goto('./');
  await expect(firstBadge(page)).toHaveText(RATED);
  await expect(page.locator('.cards .card')).toHaveCount(SPOTS.length - 1);
  expect(failed).toEqual([]);
});

test('under /rojs-fishing-map/ the manifest start_url resolves to /rojs-fishing-map/index.html, the legacy identity', async ({ page, context, request }) => {
  await mockNetwork(context, 'offline');
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifestUrl = new URL(href!, page.url());
  const m = await (await request.get(manifestUrl.href)).json() as { id?: string; start_url: string };
  expect(m).not.toHaveProperty('id');
  expect(new URL(m.start_url, manifestUrl).pathname).toBe('/rojs-fishing-map/index.html');
});
