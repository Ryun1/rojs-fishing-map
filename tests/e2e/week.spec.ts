import { expect, test, type Page } from '@playwright/test';
import { SPOTS } from '../../src/engine/data';
import { weekData } from '../../src/engine/forecast';
import { LEVELS } from '../../src/engine/rating';
import { DAYS } from '../../src/engine/time';
import { fixtureFor, freeze, mockNetwork, savedForecast, type NetKind } from './fixtures';

/* 11:00 UTC on 24 Nov is 10:00 in the Azores. */
const AT10 = '2026-11-24T11:00:00Z';
type Pico = { app: Record<string, unknown> & { manual: Record<string, unknown> }; useManual(): void };
const pico = (page: Page, fn: (p: Pico) => void) => page.evaluate(`(${fn.toString()})(window.pico)`);

async function open(page: Page, kind: NetKind = 'mid', iso = AT10): Promise<void> {
  await mockNetwork(page, kind);
  await freeze(page, iso);
  await page.goto('./?test#/week');
  if (kind !== 'offline') await expect(page.locator('.week .wk').first()).toBeVisible();
}

const boxes = (page: Page) => page.locator('.week button.wk');

test.describe('week: back link', () => {
  test('goes to the forecast and has no tab selected', async ({ page }) => {
    await open(page, 'mid');
    await expect(page.locator('[role=tab][aria-selected=true]')).toHaveCount(0);
    const back = page.getByRole('link', { name: 'Forecast' }).and(page.locator('.week a.back'));
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(page).toHaveURL(/#\/$/);
  });
});

test.describe('week', () => {
  /* Legacy 'week view: 7 days by every spot, worst hour per part of the day'. */
  test('7 days by every spot, three parts each, rated by the worst hour', async ({ page }) => {
    await open(page, 'rough');
    await expect(page.getByRole('heading', { level: 2, name: 'This week' })).toBeVisible();
    await expect(boxes(page)).toHaveCount(7 * SPOTS.length);
    /* Every box says the engine's levels, and has three segments with an icon each. */
    const ctx = { source: 'live' as const, live: fixtureFor('rough'), manual: null, warnings: [], gps: null };
    const days = weekData(ctx, new Date(AT10).getTime());
    const names: string[] = [];
    SPOTS.forEach((s, i) => {
      for (const d of days) {
        const wd = DAYS[new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay()];
        names.push(`${wd} ${d.d}, ${s.name}: ` + ['morning', 'afternoon', 'evening'].map((p, n) => p + ' ' + (d.row[i][n] === null ? 'no forecast' : LEVELS[d.row[i][n] as number])).join(', ') + (d.conf === 1 ? ' (less certain)' : d.conf === 2 ? ' (rough guide)' : ''));
      }
    });
    expect(await boxes(page).evaluateAll(els => els.map(e => e.getAttribute('aria-label')))).toEqual(names);
    expect(names[0]).toMatch(/^Tue 24, /);
    await expect(page.locator('.week .wk .seg')).toHaveCount(21 * SPOTS.length);
    await expect(page.locator('.week .wk svg')).toHaveCount(21 * SPOTS.length);
    await expect(page.locator('.week thead th.today')).toHaveText('Today');
    /* Rough sea: nothing is Good. */
    expect(await page.locator('.week .seg.l0').count()).toBe(0);
    expect(await page.locator('.week .seg.l2, .week .seg.l3').count()).toBeGreaterThan(0);
    /* One tab stop. */
    expect(await boxes(page).evaluateAll(els => els.filter(e => (e as HTMLElement).tabIndex === 0).length)).toBe(1);
    /* Forecast age: days 3 and 4 are conf1, days 5 to 7 conf2, and the header says so in words. */
    await expect(page.locator('.week thead th.conf1')).toHaveCount(2);
    await expect(page.locator('.week thead th.conf2')).toHaveCount(3);
    await expect(page.locator('.week thead th.conf1').first()).toContainText('less certain');
    await expect(page.locator('.week thead th.conf2').first()).toContainText('rough guide');
    await expect(page.locator('.week thead th').first()).not.toHaveClass(/conf/);
    await expect(page.locator('.week .fine')).toHaveText(/^Each box is morning, afternoon and evening, top to bottom \(06–12, 12–18, 18–22\), rated by its worst hour\. Tap one to look at that spot and time\. Days further out are fainter because the forecast is less certain there\.$/);
  });

  /* Legacy 'week view lists one row per spot and one column per day'. */
  test('one row per spot, by its short name, and one column per day', async ({ page }) => {
    await open(page);
    const rows = page.locator('.week tbody tr');
    await expect(rows).toHaveCount(SPOTS.length);
    await expect(page.locator('.week tbody th')).toHaveText(SPOTS.map(s => s.short || s.name));
    for (let i = 0; i < SPOTS.length; i++) {
      await expect(rows.nth(i).locator('button.wk')).toHaveCount(7);
      expect(await rows.nth(i).locator('button.wk').evaluateAll(els => els.map(e => (e.getAttribute('data-week') as string).split('|')[1]))).toEqual(Array(7).fill(SPOTS[i].id));
    }
    await expect(page.locator('.week thead th')).toHaveText(['Today', 'Wed25', 'Thu26, less certain', 'Fri27, less certain', 'Sat28, rough guide', 'Sun29, rough guide', 'Mon30, rough guide']);
    /* The chosen spot's row heading is marked. */
    await expect(page.locator('.week tbody th.sel')).toHaveText(SPOTS[0].short);
  });

  test('boxes are at least 44 px tall and the page does not scroll sideways at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    expect(await boxes(page).evaluateAll(els => Math.min(...els.map(e => e.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const r = await page.locator('.week table').evaluate(e => e.getBoundingClientRect().right);
    expect(r).toBeLessThanOrEqual(360);
  });

  /* Legacy 'tapping a week box picks that day, spot and part of the day'. Calm sea: every part is Good, so the morning wins. */
  test('tapping a box opens that spot at that day and part of the day', async ({ page }) => {
    await open(page, 'calm');
    const b = page.locator('.week button.wk[data-week="2026-11-25|madalena"]');
    await expect(b).toHaveAttribute('aria-label', 'Wed 25, Madalena: morning Good, afternoon Good, evening Good');
    await b.click();
    await expect(page).toHaveURL(/#\/spot\/madalena$/);
    const st = await page.evaluate(`(() => { const a = window.pico.app; return { spot: a.spot, len: a.len, follow: a.followNow, when: a.when }; })()`) as { spot: string; len: number; follow: boolean; when: number };
    expect(st).toEqual({ spot: 'madalena', len: 6, follow: false, when: Date.parse('2026-11-25T07:00:00Z') });
    await expect(page.locator('.spot header button.when')).toContainText('Wed 25 Nov · 06:00–12:00');
    /* The spot screen focuses its heading, so nothing is announced on top of it. */
    await expect(page.getByRole('heading', { level: 1, name: /^Madalena/ })).toBeFocused();
    await expect(page.locator('#announce')).toHaveText('');
    /* The window length is used, not saved (legacy pickWeek did not save it). */
    const prefs = await page.evaluate(() => localStorage.getItem('pico-prefs-v1'));
    expect(prefs === null || JSON.parse(prefs).len !== 6).toBe(true);
  });

  /* Legacy 'week view says when typed values are in use'. */
  test('a key names the four shapes under the grid, above the note', async ({ page }) => {
    await open(page, 'mid');
    const key = page.locator('.week .key');
    await expect(key.locator('span')).toHaveText(['Good', 'Fair', 'Poor', 'Unsafe']);
    await expect(key.locator('svg')).toHaveCount(4);
    /* Each word has its shape: circle, triangle, square, cross. */
    expect(await key.locator('svg').evaluateAll(els => els.map(e => e.firstElementChild!.classList[0]))).toEqual(['s0', 's1', 's2', 's3bg']);
    const y = async (sel: string) => (await page.locator(sel).boundingBox())!.y;
    expect(await y('.week .key')).toBeGreaterThan(await y('.week .card'));
    expect(await y('.week .key')).toBeLessThan(await y('.week .fine'));
  });

  test('the key adds "No forecast" only when a box has a part without one', async ({ page }) => {
    /* The forecast ends at 15:00 UTC on the 26th, so that day's evening and later parts have none. */
    await mockNetwork(page, 'mid', [], { until: Date.parse('2026-11-26T15:00:00Z') });
    await freeze(page, AT10);
    await page.goto('./?test#/week');
    await expect(page.locator('.week .wk').first()).toBeVisible();
    await expect(page.locator('.week .key span')).toHaveText(['Good', 'Fair', 'Poor', 'Unsafe', 'No forecast']);
    await expect(page.locator('.week .key svg').last().locator('circle.sn')).toHaveCount(1);
  });

  test('says so, and offers the forecast, when typed values are in use', async ({ page }) => {
    await open(page);
    await pico(page, p => p.useManual());
    await expect(boxes(page)).toHaveCount(0);
    await expect(page.locator('.week')).toContainText('The week comes from the live forecast, and you are using your own values.');
    await page.getByRole('button', { name: 'Use the forecast again' }).click();
    await expect(boxes(page)).toHaveCount(7 * SPOTS.length);
  });

  test('says there is no forecast when none is loaded', async ({ page }) => {
    await open(page, 'offline');
    await expect(page.locator('.week')).toContainText('No forecast loaded, so there is no week to show.');
    await expect(boxes(page)).toHaveCount(0);
  });

  test('says when the saved forecast does not reach today', async ({ page }) => {
    await mockNetwork(page, 'offline');
    await savedForecast(page, 'mid', new Date('2027-03-01T10:00:00Z').getTime());
    await freeze(page, '2027-03-01T11:00:00Z');
    await page.goto('./?test#/week');
    await expect(page.locator('.week')).toContainText('The saved forecast does not reach today. Refresh it.');
  });

  test('arrow keys move over the grid, with one tab stop', async ({ page }) => {
    await open(page);
    await boxes(page).first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(boxes(page).nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(boxes(page).nth(1 + 7)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(boxes(page).nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(boxes(page).last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(boxes(page).first()).toBeFocused();
    expect(await boxes(page).evaluateAll(els => els.filter(e => (e as HTMLElement).tabIndex === 0).length)).toBe(1);
  });

  test('the box for the chosen spot and time is marked and is the tab stop', async ({ page }) => {
    await open(page);
    const sel = page.locator('.week .wk.sel');
    await expect(sel).toHaveCount(1);
    await expect(sel).toHaveAttribute('data-week', '2026-11-24|madalena');
    await expect(sel).toHaveJSProperty('tabIndex', 0);
  });
});
