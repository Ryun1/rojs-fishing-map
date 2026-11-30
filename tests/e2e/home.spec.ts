import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SPOTS } from '../../src/engine/data';
import { LEVELS, spotCond, type CondCtx, type Live } from '../../src/engine/conditions';
import { rankSpots, summary } from '../../src/engine/forecast';
import { summaryParts } from '../../src/engine/text';
import { whenAt } from '../../src/engine/time';
import { WARN } from '../engine/fixtures';
import { fixtureFor, freeze, mockNetwork, savedForecast } from './fixtures';

type G = Record<string, { summary: Record<string, string>; rankSpots: Record<string, { spot: string; level: number | null }[]> }>;
const GF = JSON.parse(readFileSync('tests/golden/forecast.json', 'utf8')) as G;

/* 10:00 UTC on 24 Nov is 09:00 in the Azores. */
const NOV = '2026-11-24T10:00:00Z';
const T10 = Date.UTC(2026, 10, 24, 10);
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

const verdict = (page: Page) => page.locator('.verdict');
const cards = (page: Page) => page.locator('.cards .card');
const markers = (page: Page) => page.locator('.map .mk');
const slider = (page: Page) => page.getByRole('region', { name: 'When' }).getByRole('slider');
const textOf = async (page: Page, sel: string): Promise<string> => norm(await page.locator(sel).evaluate(e => e.textContent ?? ''));

async function open(page: Page, kind: 'mid' | 'offline' = 'mid', iso = NOV, path = 'app.html'): Promise<void> {
  await mockNetwork(page, kind);
  await freeze(page, iso);
  await page.goto(path);
  if (kind !== 'offline') await expect(page.locator('#status')).toContainText('Forecast');
}

/* What the engine's text builder says for the home verdict (the chosen spot is the default, Madalena). */
function expected(utc: number, live: Live | null, o: { followNow: boolean; loading?: boolean }): string {
  const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };
  const when = whenAt(utc), conds = SPOTS.map((s, i) => spotCond(s, i, when, ctx));
  const sm = summary(when, conds, ctx, { followNow: o.followNow, fish: '', spot: 0 });
  return norm(summaryParts(sm, when, { followNow: o.followNow, manual: false, loading: !!o.loading, live: !!live }).join(''));
}

test.describe('home', () => {
  test('verdict and cards follow the engine, and match the golden case at 11:00', async ({ page }) => {
    await open(page);
    const live = fixtureFor('mid');
    await expect.poll(() => textOf(page, '.verdict .sum')).toBe(expected(T10, live, { followNow: true }));
    const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };
    const order = rankSpots(T10, 3, '', ctx).map(r => r.spot.name);
    await expect(cards(page)).toHaveCount(5);
    await expect(cards(page).locator('.nm')).toHaveText(order);

    /* Four half hours on: 11:00 local, 12:00 UTC, the golden summary and ranking for that case. */
    await slider(page).focus();
    for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowRight');
    await expect(slider(page)).toHaveAttribute('aria-valuetext', /^Tue 24 Nov 11:00/);
    await expect.poll(() => textOf(page, '.verdict .sum')).toBe(GF.mid.summary['2026-11-24T12:00Z|madalena|']);
    const g = GF.mid.rankSpots['2026-11-24T12:00Z|3|'];
    await expect(cards(page).locator('.nm')).toHaveText(g.map(r => SPOTS.find(s => s.id === r.spot)!.name));
    await expect(cards(page).locator('.badge')).toHaveText(g.map(r => (r.level === null ? 'No forecast' : LEVELS[r.level])));
    await expect(cards(page).first()).toContainText('White seabream 85 at 11:00');
    await expect(cards(page).first()).toContainText('At worst: Waves about 0.9 m here; Fair from 0.7 m.');
    await expect(cards(page).first().locator('img')).toHaveAttribute('src', /sargo[^/]*\.jpg$/);
    await expect(page.locator('.ranked h3')).toHaveText('Best spots, Tue 24 Nov 11:00–14:00');
  });

  test('the map has a marker per spot, its level matching the card badge', async ({ page }) => {
    await open(page);
    await expect(markers(page)).toHaveCount(5);
    const n = await cards(page).count();
    for (let k = 0; k < n; k++) {
      const card = cards(page).nth(k);
      const id = await card.getAttribute('data-spot');
      const badge = norm(await card.locator('.badge').innerText());
      const mk = page.locator(`.map .mk[data-spot="${id}"]`);
      const level = badge === 'No forecast' ? 'x' : String(LEVELS.indexOf(badge));
      await expect(mk).toHaveAttribute('data-level', level);
      await expect(mk.locator('.shape.on')).toHaveClass(new RegExp('\\bs' + level + '\\b'));
      await expect(mk).toHaveAttribute('aria-label', SPOTS.find(s => s.id === id)!.name + ', ' + badge);
    }
    await expect(page.getByRole('button', { name: 'Madalena, Fair' })).toHaveCount(1);
    await expect(page.locator('.legend')).toContainText('© OpenStreetMap contributors');
    await expect(page.locator('.map .dial')).toHaveText(['Wind F5', 'Sea 1.0 m']);
  });

  test('map markers are one tab stop with arrow keys, and open the spot', async ({ page }) => {
    await open(page);
    await expect(page.locator('.map .mk[tabindex="0"]')).toHaveCount(1);
    await page.locator('.map .mk[data-spot="madalena"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.map .mk[data-spot="saoroque"]')).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.locator(`.map .mk[data-spot="${SPOTS[SPOTS.length - 1].id}"]`)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#/spot/${SPOTS[SPOTS.length - 1].id}$`));
  });

  test('no forecast and nothing saved: no ratings, and the verdict says so', async ({ page }) => {
    await open(page, 'offline');
    await expect(page.locator('#status')).toContainText('No forecast');
    await expect(cards(page)).toHaveCount(5);
    await expect(cards(page).locator('.badge')).toHaveText(Array(5).fill('No forecast'));
    for (const m of await markers(page).all()) await expect(m).toHaveAttribute('aria-label', /, no forecast$/);
    await expect(verdict(page).locator('h3')).toHaveText('No forecast for this time');
    await expect.poll(() => textOf(page, '.verdict .sum')).toBe(expected(T10, null, { followNow: true }));
    await expect(verdict(page)).toContainText('The forecast could not be loaded. Tide, light and the fish in season are still shown below.');
    await expect(verdict(page).getByRole('button', { name: 'Try the forecast again' })).toBeVisible();
    await expect(page.locator('.ranked .msg')).toHaveText('No forecast loaded. Refresh the forecast, or enter conditions by hand under About.');
    await expect(page.locator('.strip-at')).toHaveText('no forecast');
  });

  test('while the first forecast loads, the verdict says it is loading', async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>(r => { release = r; });
    await mockNetwork(page, 'mid', [], { gate });
    await freeze(page, NOV);
    await page.goto('app.html');
    await expect(verdict(page).locator('h3')).toHaveText('Loading the forecast…');
    await expect.poll(() => textOf(page, '.verdict .sum')).toBe(expected(T10, null, { followNow: true, loading: true }));
    await expect(verdict(page).getByRole('button')).toHaveCount(0);
    release();
    await expect(verdict(page).locator('h3')).not.toHaveText('Loading the forecast…');
  });

  test('typed values show the "Using your own conditions" banner', async ({ page }) => {
    await open(page, 'offline', NOV, 'app.html?test');
    await page.evaluate(() => (window as unknown as { pico: { useManual(): void } }).pico.useManual());
    await expect(page.locator('.manual')).toContainText('Using your own conditions. Every spot is rated from the values you entered by hand.');
    await expect(page.locator('.manual').getByRole('button', { name: 'Load the forecast' })).toBeVisible();
    for (const b of await cards(page).locator('.badge').all()) await expect(b).not.toHaveText('No forecast');
    await expect(verdict(page).locator('.eyebrow')).toHaveText('Now · your own values');
  });

  test('a yellow sea warning shows the IPMA banner', async ({ page }) => {
    await mockNetwork(page, 'mid', WARN);
    await freeze(page, NOV);
    await page.goto('app.html');
    await expect(page.locator('.warnbanner')).toHaveText('IPMA warning in force: sea state (yellow) until Thu 26 Nov, 00:00.');
    await expect(page.locator('.warnnote')).toHaveCount(0);
  });

  test('warnings note when the warnings are missing or older than the forecast', async ({ page }) => {
    await savedForecast(page, 'mid', Date.UTC(2026, 10, 24, 9));
    await open(page, 'offline');
    await expect(page.locator('.warnnote')).toHaveText('Official warnings not checked.');
    await page.evaluate(() => localStorage.setItem('pico-warn-v1', JSON.stringify({ at: Date.UTC(2026, 10, 24, 4), list: [] })));
    await page.reload();
    await expect(page.locator('.warnnote')).toHaveText('Official warnings not checked since Tue 03:00.');
  });

  test('a window across midnight reads next day (legacy test)', async ({ page }) => {
    /* 00:00 UTC on 25 Nov is 23:00 on 24 Nov in the Azores; the window is 3 h. */
    await open(page, 'mid', '2026-11-25T00:00:00Z');
    await expect(page.locator('.ranked h3')).toHaveText('Best spots, Tue 24 Nov 23:00–02:00 next day');
  });

  test('Enter on a card opens the spot, and Back returns focus to the card', async ({ page }) => {
    await open(page);
    const third = cards(page).nth(2), id = await third.getAttribute('data-spot');
    await third.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#/spot/${id}$`));
    await page.goBack();
    await expect(page).toHaveURL(/#\/$|app\.html$/);
    await expect(page.locator(`.cards .card[data-spot="${id}"]`)).toBeFocused();
  });

  test('the scrubber says which spot its strip shows', async ({ page }) => {
    await open(page);
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid'), manual: null, warnings: [], gps: null };
    await expect(page.locator('.strip-at')).toHaveText('at ' + rankSpots(T10, 3, '', ctx)[0].spot.name);
  });

  test('the time bar sticks under the top bar and the content scrolls under it', async ({ page }) => {
    await open(page);
    const bar = page.getByRole('region', { name: 'When' });
    const b0 = (await bar.boundingBox())!, m0 = (await page.locator('.mapbox').boundingBox())!;
    expect(m0.y).toBeGreaterThanOrEqual(b0.y + b0.height - 1);
    await page.mouse.wheel(0, 600);
    await expect.poll(async () => (await bar.boundingBox())!.y).toBeLessThanOrEqual(1);
    /* The last card scrolls into view below the bar, not under it, when focused. */
    const last = cards(page).last();
    await last.focus();
    const bb = (await bar.boundingBox())!, lb = (await last.boundingBox())!;
    expect(lb.y).toBeGreaterThanOrEqual(bb.y + bb.height - 1);
  });

  test('no horizontal scroll at 360 px, and cards are 44 px targets', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    for (const c of await cards(page).all()) expect((await c.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test('at 900 px and wider the map and the list sit side by side', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await open(page);
    const m = (await page.locator('.mapbox').boundingBox())!, l = (await page.locator('.ranked').boundingBox())!;
    expect(l.x).toBeGreaterThanOrEqual(m.x + m.width);
    expect(Math.abs(l.y - m.y)).toBeLessThan(80);
  });

  test('marker colours cross-fade, except with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page);
    const dur = () => page.locator('.map .mk .shape').first().evaluate(e => parseFloat(getComputedStyle(e).transitionDuration));
    expect(await dur()).toBeGreaterThan(0.1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await dur()).toBeLessThan(0.01);
  });
});
