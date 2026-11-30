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
  await page.goto('app.html?test#/week');
  if (kind !== 'offline') await expect(page.locator('.week .wk').first()).toBeVisible();
}

const boxes = (page: Page) => page.locator('.week button.wk');

test.describe('week', () => {
  /* Legacy 'week view: 7 days by 5 spots, worst hour per part of the day'. */
  test('7 days by 5 spots, three parts each, rated by the worst hour', async ({ page }) => {
    await open(page, 'rough');
    await expect(page.getByRole('heading', { level: 2, name: 'This week' })).toBeVisible();
    await expect(boxes(page)).toHaveCount(35);
    await expect(page.locator('.week thead th')).toHaveText(SPOTS.map(s => s.short));
    /* Every box says the engine's levels, and has three segments with an icon each. */
    const ctx = { source: 'live' as const, live: fixtureFor('rough'), manual: null, warnings: [], gps: null };
    const days = weekData(ctx, new Date(AT10).getTime());
    const names: string[] = [];
    for (const d of days) {
      const wd = DAYS[new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay()];
      SPOTS.forEach((s, i) => names.push(`${wd} ${d.d}, ${s.name}: ` + ['morning', 'afternoon', 'evening'].map((p, n) => p + ' ' + (d.row[i][n] === null ? 'no forecast' : LEVELS[d.row[i][n] as number])).join(', ')));
    }
    expect(await boxes(page).evaluateAll(els => els.map(e => e.getAttribute('aria-label')))).toEqual(names);
    expect(names[0]).toMatch(/^Tue 24, /);
    await expect(page.locator('.week .wk .seg')).toHaveCount(105);
    await expect(page.locator('.week .wk svg')).toHaveCount(105);
    await expect(page.locator('.week tbody th.today')).toHaveText('Today');
    /* Rough sea: nothing is Good. */
    expect(await page.locator('.week .seg.l0').count()).toBe(0);
    expect(await page.locator('.week .seg.l2, .week .seg.l3').count()).toBeGreaterThan(0);
    /* One tab stop. */
    expect(await boxes(page).evaluateAll(els => els.filter(e => (e as HTMLElement).tabIndex === 0).length)).toBe(1);
    await expect(page.locator('.week .fine')).toHaveText(/^Each box is morning, afternoon and evening \(06–12, 12–18, 18–22\), rated by its worst hour\. Tap one to look at that spot and time\.$/);
  });

  test('boxes are at least 44 px tall and the page does not scroll sideways at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    expect(await boxes(page).evaluateAll(els => Math.min(...els.map(e => e.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const r = await page.locator('.week table').evaluate(e => e.getBoundingClientRect().right);
    expect(r).toBeLessThanOrEqual(360);
  });

  /* Legacy 'tapping a week box picks that day, spot and part of the day'. */
  test('tapping a box opens that spot at that day and part of the day', async ({ page }) => {
    await open(page);
    const b = boxes(page).nth(7);
    const [date, id] = (await b.getAttribute('data-week'))!.split('|');
    await b.click();
    await expect(page).toHaveURL(new RegExp('#/spot/' + id + '$'));
    const st = await page.evaluate(`(() => { const a = window.pico.app; return { spot: a.spot, len: a.len, follow: a.followNow, when: a.when }; })()`) as { spot: string; len: number; follow: boolean; when: number };
    expect(st.spot).toBe(id);
    expect(st.follow).toBe(false);
    expect([6, 4]).toContain(st.len);
    /* The day and the start of a part of the day, in Azores time. */
    const local = new Date(st.when).toLocaleString('sv', { timeZone: 'Atlantic/Azores' });
    expect(local.slice(0, 10)).toBe(date);
    expect(['06:00:00', '12:00:00', '18:00:00']).toContain(local.slice(11));
    expect(st.len).toBe(({ '06': 6, '12': 6, '18': 4 } as Record<string, number>)[local.slice(11, 13)]);
    await expect(page.locator('.spot header button.when')).toContainText(/\d\d:00–\d\d:00/);
    await expect(page.locator('#announce')).toContainText(SPOTS.find(s => s.id === id)!.name);
  });

  /* Legacy 'week view says when typed values are in use'. */
  test('says so, and offers the forecast, when typed values are in use', async ({ page }) => {
    await open(page);
    await pico(page, p => p.useManual());
    await expect(boxes(page)).toHaveCount(0);
    await expect(page.locator('.week')).toContainText('The week comes from the live forecast, and you are using your own values.');
    await page.getByRole('button', { name: 'Use the forecast again' }).click();
    await expect(boxes(page)).toHaveCount(35);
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
    await page.goto('app.html?test#/week');
    await expect(page.locator('.week')).toContainText('The saved forecast does not reach today. Refresh it.');
  });

  test('arrow keys move over the grid, with one tab stop', async ({ page }) => {
    await open(page);
    await boxes(page).first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(boxes(page).nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(boxes(page).nth(1 + SPOTS.length)).toBeFocused();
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
