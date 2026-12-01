import { expect, test, type Page } from '@playwright/test';
import { spotCond, type CondCtx } from '../../src/engine/conditions';
import { SPECIES, SPOTS } from '../../src/engine/data';
import { bestPerFish } from '../../src/engine/forecast';
import { LEVELS } from '../../src/engine/rating';
import { seasonLevel } from '../../src/engine/species';
import { whenAt } from '../../src/engine/time';
import { fishOrder, NEEDS_FORECAST, NO_SPOT, SOURCE } from '../../src/ui/fishview';
import { fixtureFor, freeze, mockNetwork, type NetKind } from './fixtures';

/* 11:00 UTC on 24 Nov is 10:00 in the Azores. */
const AT10 = '2026-11-24T11:00:00Z';
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

type Pico = { app: Record<string, unknown>; useManual(): void };
const pico = (page: Page, fn: (p: Pico) => void) => page.evaluate(`(${fn.toString()})(window.pico)`);

async function open(page: Page, kind: NetKind = 'mid', hash = '#/fish', iso = AT10, until?: number): Promise<void> {
  await mockNetwork(page, kind, [], { until });
  await freeze(page, iso);
  await page.goto('./?test' + hash);
  if (kind !== 'offline') await expect(page.locator('#status')).toContainText('Forecast');
}

function ctxFor(kind: Exclude<NetKind, 'offline'>): CondCtx {
  return { source: 'live', live: fixtureFor(kind), manual: { sst: 19, waveH: 1.8, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 }, warnings: [], gps: null };
}
/* The list's rows in order: the engine's best spot per fish, ordered as the list orders them (fishOrder). */
function engineBest(kind: Exclude<NetKind, 'offline'>, iso = AT10, month?: number) {
  const at = whenAt(Date.parse(iso)), ctx = ctxFor(kind);
  return fishOrder(bestPerFish(SPOTS.map((s, i) => spotCond(s, i, at, ctx)), at), month ?? at.month);
}
const seasonText = (sp: (typeof SPECIES)[number], m: number, mon: string): string =>
  sp.ev.season === 'estimated' ? 'No season data' : seasonLevel(sp.season[m - 1])[0] + ' in ' + mon;

const rows = (page: Page) => page.locator('.fishlist .fishcard');
const chips = (page: Page) => page.locator('.fishdetail .months button');
const bars = (page: Page) => page.locator('.fishdetail .spark button');

test.describe('fish', () => {
  test('the list has one row per fish with its season and best spot, best score first', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Fish' })).toBeVisible();
    await expect(rows(page)).toHaveCount(SPECIES.length);
    const want = engineBest('mid');
    await expect(rows(page)).toHaveCount(SPECIES.length);
    for (const [k, b] of want.entries()) {
      const row = rows(page).nth(k);
      await expect(row).toHaveAttribute('data-fish', b.sp.id);
      await expect(row).toHaveAttribute('href', '#/fish/' + b.sp.id);
      await expect(row.locator('.sname')).toHaveText(norm(b.sp.name + ' ' + b.sp.pt));
      await expect(row.locator('.season')).toHaveText(seasonText(b.sp, 11, 'Nov'));
      if (!b.spot || b.level === null) throw new Error('mid should rate every fish');
      await expect(row.locator('.best .spotname')).toHaveText(b.spot.name);
      await expect(row.locator('.best .badge')).toHaveText(LEVELS[b.level]);
      await expect(row.locator('.num')).toHaveText(String(b.score));
    }
    await expect(page.locator('.fishlist .when')).toHaveText('Tue 24 Nov, 10:00');
    await expect(page.locator('.fishlist .intro')).toContainText('among the spots rated Good or Fair');
  });

  /* Legacy 'best spot for each fish leaves out Poor and Unsafe spots' (forecast.test.js:447). With the long-period
     swell Madalena is Unsafe at 10:00 (the 14 s period raises its 1.6 m by 1.56), though it would give the white seabream its best score. */
  test('Poor and Unsafe spots never appear as the best spot', async ({ page }) => {
    const at = whenAt(Date.parse(AT10)), ctx = ctxFor('long');
    expect(spotCond(SPOTS[0], 0, at, ctx).rating?.level).toBe(3);
    await open(page, 'long');
    await expect(rows(page)).toHaveCount(SPECIES.length);
    await expect(page.locator('.fishlist .best .spotname', { hasText: 'Madalena' })).toHaveCount(0);
    const badges = await page.locator('.fishlist .best .badge').allTextContents();
    expect(badges.length).toBe(SPECIES.length);
    for (const b of badges) expect(['Good', 'Fair']).toContain(b);
    const sargo = engineBest('long').find(b => b.sp.id === 'sargo')!;
    expect(sargo.spot?.id).not.toBe('madalena');
    await expect(page.locator('.fishcard[data-fish="sargo"] .best .spotname')).toHaveText(sargo.spot!.name);
  });

  test('a row with no Good or Fair spot says so', async ({ page }) => {
    await open(page, 'rough');
    await expect(rows(page)).toHaveCount(SPECIES.length);
    await expect(page.locator('.fishlist .nospot')).toHaveText(Array(SPECIES.length).fill('No Good or Fair spot'));
    await expect(page.locator('.fishlist .best')).toHaveCount(0);
  });

  /* Legacy 'a fish with no landings curve says its season is estimated': last, with no season level. */
  test('a fish with no landings curve is last without a forecast and says it has no season data', async ({ page }) => {
    await open(page, 'offline');
    await expect(rows(page)).toHaveCount(SPECIES.length);
    await expect(rows(page).last()).toHaveAttribute('data-fish', 'lizardfish');
    await expect(rows(page).last().locator('.season')).toHaveText('No season data');
    await rows(page).last().click();
    await expect(page.locator('.fishdetail .peak')).toHaveText('No season data, a flat guess');
    await expect(page.locator('.fishdetail .reading .num')).toHaveText('–');
    await expect(page.locator('.fishdetail .reading .word')).toHaveText('No data');
  });

  test('with no forecast every row needs one', async ({ page }) => {
    await open(page, 'offline');
    await expect(rows(page)).toHaveCount(SPECIES.length);
    await expect(page.locator('.fishlist .nospot')).toHaveText(Array(SPECIES.length).fill('Needs a forecast for this time.'));
  });

  test('tapping a row opens that fish, with the Fish tab still selected', async ({ page }) => {
    await open(page);
    await page.locator('.fishcard[data-fish="sargo"]').click();
    await expect(page).toHaveURL(/#\/fish\/sargo$/);
    await expect(page.getByRole('heading', { level: 2, name: /^White seabream/ })).toBeVisible();
    await expect(page.locator('#tab-fish')).toHaveAttribute('aria-selected', 'true');
    /* The Fish tab goes back to the list from a fish. */
    await page.locator('#tab-fish').click();
    await expect(page).toHaveURL(/#\/fish$/);
    await expect(rows(page)).toHaveCount(SPECIES.length);
  });

  test('the sargo page shows 12 month bars, the caveat and source line, and no week list', async ({ page }) => {
    await open(page, 'mid', '#/fish/sargo');
    const d = page.locator('.fishdetail');
    await expect(d.getByRole('heading', { level: 2 })).toHaveText(/^White seabream/);
    await expect(d.locator('h3')).toHaveText(['Season']);
    await expect(bars(page)).toHaveCount(12);
    await expect(chips(page)).toHaveCount(12);
    await expect(d.locator('.months button[aria-pressed="true"]')).toHaveText('Nov');
    await expect(d.locator('.spark button.on')).toHaveAttribute('aria-label', /^White seabream, November: \d+$/);
    await expect(d.locator('.hazard')).toHaveText('Take these with a pinch of salt. They come from commercial boat landings, not shore fishing. Boats fish deeper, further out and for the market, so these curves show roughly when each fish is around, not when it bites from the rocks. Your own catches and local knowledge count for more.');
    await expect(d.locator('.hazard b')).toHaveText('Take these with a pinch of salt.');
    await expect(d.locator('.source')).toHaveText(SOURCE);
    await expect(d.locator('.source')).toContainText('Lizardfish is too rarely landed to have a curve, so it is shown as a flat guess.');
  });

  test('a fish page shows its best spot at the chosen time and links to it', async ({ page }) => {
    const iso = '2026-11-24T12:00:00Z';
    await open(page, 'mid', '#/fish/sargo', iso);
    const b = engineBest('mid', iso).find(x => x.sp.id === 'sargo')!;
    if (!b.spot || b.level === null) throw new Error('mid should rate sargo');
    const line = page.locator('.fishdetail .bestnow');
    /* 12:00 UTC is 11:00 in the Azores. */
    await expect(line).toContainText('Best spot at 11:00:');
    await expect(line).toContainText(LEVELS[b.level]);
    await expect(line.getByRole('link', { name: b.spot.name })).toHaveAttribute('href', '#/spot/' + b.spot.id);
    await expect(page.getByText('Best time each day')).toHaveCount(0);
    await line.getByRole('link', { name: b.spot.name }).click();
    await expect(page).toHaveURL(new RegExp('#/spot/' + b.spot.id + '$'));
  });

  test('a fish page with no Good or Fair spot says so', async ({ page }) => {
    await open(page, 'rough', '#/fish/sargo');
    await expect(page.locator('.fishdetail .bestnow')).toHaveText(NO_SPOT);
    await expect(page.locator('.fishdetail .bestnow a')).toHaveCount(0);
  });

  test('the month chips and the bars respond to the arrow keys', async ({ page }) => {
    await open(page, 'mid', '#/fish/sargo');
    const pressed = page.locator('.fishdetail .months button[aria-pressed="true"]');
    /* One tab stop: the chosen month. */
    await expect(page.locator('.fishdetail .months button[tabindex="0"]')).toHaveCount(1);
    await pressed.focus();
    await page.keyboard.press('ArrowRight');
    await expect(pressed).toHaveText('Dec');
    await expect(pressed).toBeFocused();
    await expect(page.locator('.fishdetail .spark button.on')).toHaveAttribute('aria-label', /December/);
    await page.keyboard.press('ArrowRight');
    await expect(pressed).toHaveText('Jan');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(pressed).toHaveText('Nov');
    await expect(pressed).toBeFocused();
    await page.keyboard.press('Home');
    await expect(pressed).toHaveText('Jan');
    await page.keyboard.press('End');
    await expect(pressed).toHaveText('Dec');
    await expect(page.locator('.fishdetail .reading')).toContainText('December');
    /* The bars rove too (focus only, as legacy); Enter picks the month. */
    await page.locator('.fishdetail .spark button.on').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(bars(page).nth(10)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(pressed).toHaveText('Nov');
    await expect(bars(page).nth(10)).toBeFocused();
  });

  test('the bars keep a single tab stop when the month changes', async ({ page }) => {
    await open(page, 'mid', '#/fish/sargo');
    await page.locator('.fishdetail .spark button.on').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(bars(page).nth(9)).toBeFocused();
    await page.locator('.fishdetail .months button', { hasText: 'Mar' }).click();
    await expect(page.locator('.fishdetail .spark button[tabindex="0"]')).toHaveCount(1);
    await expect(bars(page).nth(2)).toHaveAttribute('tabindex', '0');
  });

  test('the month picked on a fish does not stick once you leave it', async ({ page }) => {
    await open(page, 'mid', '#/fish');
    await page.locator('.fishcard[data-fish="veja"]').click();
    await page.locator('.fishdetail .months button', { hasText: 'Jul' }).click();
    await expect(page.locator('.fishdetail .months button[aria-pressed="true"]')).toHaveText('Jul');
    await page.locator('.fishdetail a.back').click();
    await expect(page).toHaveURL(/#\/fish$/);
    await expect(page.locator('.fishcard[data-fish="veja"] .season')).toHaveText(/in Nov$/);
    await page.locator('.fishcard[data-fish="veja"]').click();
    await expect(page.locator('.fishdetail .months button[aria-pressed="true"]')).toHaveText('Nov');
  });

  /* Legacy Seasons tab: which fish are in season in any month, across all fish. */
  test('the list has month chips: they start at the chosen month and change the season column (and ties in the order)', async ({ page }) => {
    await open(page, 'mid', '#/fish');
    const group = page.getByRole('group', { name: 'Season month' });
    await expect(group.getByRole('button')).toHaveCount(12);
    await expect(group.locator('button[aria-pressed="true"]')).toHaveText('Nov');
    expect(await group.getByRole('button').evaluateAll(els => els.filter(e => (e as HTMLElement).tabIndex === 0).length)).toBe(1);
    expect(await rows(page).evaluateAll(els => els.map(e => e.getAttribute('data-fish')))).toEqual(engineBest('mid').map(b => b.sp.id));
    await group.getByRole('button', { name: 'July' }).click();
    await expect(group.locator('button[aria-pressed="true"]')).toHaveText('Jul');
    for (const sp of SPECIES) {
      await expect(page.locator(`.fishcard[data-fish="${sp.id}"] .season`)).toHaveText(seasonText(sp, 7, 'Jul'));
    }
    await expect(page.locator('.fishlist .intro')).toContainText('in season in July');
    /* The best spots are still for the chosen time; only fish with equal scores reorder by July's season. */
    expect(await rows(page).evaluateAll(els => els.map(e => e.getAttribute('data-fish')))).toEqual(engineBest('mid', AT10, 7).map(b => b.sp.id));
    /* Arrow keys move and wrap, as on a fish's page. */
    await group.locator('button[aria-pressed="true"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(group.locator('button[aria-pressed="true"]')).toHaveText('Aug');
    await expect(group.getByRole('button', { name: 'August' })).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowRight');
    await expect(group.locator('button[aria-pressed="true"]')).toHaveText('Jan');
  });

  test('the season month follows the chosen time', async ({ page }) => {
    await open(page, 'offline', '#/fish', '2026-07-01T12:00:00Z');
    await expect(page.locator('.fishcard .season').first()).toHaveText(/in Jul$/);
    /* The failed load's banner moves the list down when it arrives; wait for it, and bring the row clear of the tab bar,
       so the tap lands on the row. */
    await expect(page.locator('.banner')).toBeVisible();
    const bonito = page.locator('.fishcard[data-fish="bonito"]');
    await bonito.evaluate(e => e.scrollIntoView({ block: 'center' }));
    await bonito.click();
    await expect(page.locator('.fishdetail .months button[aria-pressed="true"]')).toHaveText('Jul');
    /* No forecast at all: just that, with nothing about typed values. */
    await expect(page.locator('.fishdetail .bestnow')).toHaveText(NEEDS_FORECAST);
  });

  test('the back link returns to the list with focus on that fish', async ({ page }) => {
    await open(page);
    await page.locator('.fishcard[data-fish="moray"]').click();
    await expect(page.getByRole('heading', { level: 2, name: 'Moray eel' })).toBeFocused();
    await expect(page.locator('.fishdetail .fishpic, .fishdetail svg.pic')).toHaveCount(1);
    await page.locator('.fishdetail a.back').click();
    await expect(page).toHaveURL(/#\/fish$/);
    await expect(page.locator('.fishcard[data-fish="moray"]')).toBeFocused();
  });

  test('an unknown fish goes to the list without a history entry', async ({ page }) => {
    await page.goto('about:blank');
    const before = await page.evaluate(() => history.length);
    await open(page, 'mid', '#/fish/nowhere');
    await expect(page).toHaveURL(/#\/fish$/);
    await expect(rows(page)).toHaveCount(SPECIES.length);
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
  });

  test('at 360 px nothing scrolls sideways and the targets are at least 44 px tall', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page);
    const wide = (): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(await wide()).toBe(false);
    for (const b of await rows(page).all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await rows(page).first().click();
    await expect(page.locator('.fishdetail .bestnow a')).toHaveCount(1);
    expect(await wide()).toBe(false);
    for (const b of await chips(page).all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((await page.locator('.fishdetail .bestnow a').boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((await page.locator('.fishdetail a.back').boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
