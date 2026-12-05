import { expect, test, type Page } from '@playwright/test';
import { SPOTS } from '../../src/engine/data';
import { LEVELS, type CondCtx } from '../../src/engine/conditions';
import { rankSpots } from '../../src/engine/forecast';
import { freeze, mockNetwork, savedForecast } from './fixtures';

const NOV = '2026-11-24T10:00:00Z';

async function open(page: Page, kind: 'mid' | 'offline', path = './#/about'): Promise<void> {
  await mockNetwork(page, kind);
  await freeze(page, NOV);
  if (kind !== 'offline') await savedForecast(page, 'mid', Date.UTC(2026, 10, 24, 9, 30));
  await page.goto(path);
}
const rate = (page: Page) => page.getByRole('button', { name: 'Rate the spots with these values' });
const badges = (page: Page) => page.locator('.cards .card .badge');

test.describe('about: what-if', () => {
  test('has the legacy fields, defaults, ranges and options', async ({ page }) => {
    await open(page, 'offline');
    const f = page.getByRole('region', { name: 'Enter conditions by hand' });
    const temp = f.getByLabel('Sea temp °C');
    await expect(temp).toHaveValue('19');
    await expect(temp).toHaveAttribute('step', '0.1');
    await expect(temp).toHaveAttribute('min', '8');
    await expect(temp).toHaveAttribute('max', '30');
    await expect(temp).toHaveAttribute('inputmode', 'decimal');
    await expect(f.getByLabel('Swell height m')).toHaveValue('1.8');
    await expect(f.getByLabel('Swell height m')).toHaveAttribute('max', '12');
    await expect(f.getByLabel('Swell from')).toHaveValue('315');
    await expect(f.getByLabel('Swell period s')).toHaveValue('10');
    await expect(f.getByLabel('Swell period s')).toHaveAttribute('inputmode', 'numeric');
    await expect(f.getByLabel('Wind (Beaufort)')).toHaveValue('4');
    await expect(f.getByLabel('Wind from')).toHaveValue('270');
    await expect(f.getByLabel('Tide')).toHaveValue('rising');
    await expect(f.getByLabel('Swell from').locator('option')).toHaveText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
    await expect(f.getByLabel('Wind (Beaufort)').locator('option')).toHaveCount(13);
    await expect(f.getByLabel('Wind (Beaufort)').locator('option').nth(12)).toHaveText('F12');
    await expect(f.getByLabel('Tide').locator('option')).toHaveText(['Rising', 'Falling', 'Slack high', 'Slack low']);
  });

  test('a 3.0 m swell, rated, rates each spot as the engine does for those values and shows the manual banner', async ({ page }) => {
    await open(page, 'mid');
    await page.getByLabel('Swell height m').fill('3.0');
    await page.getByLabel('Tide').selectOption('falling');
    await page.getByLabel('Tide').selectOption('rising');
    /* Typing alone does not switch the app. */
    await page.getByRole('tab', { name: 'Forecast' }).click();
    await expect(page.locator('.manual')).toHaveCount(0);
    await page.getByRole('link', { name: 'About and settings' }).click();
    await expect(page.getByLabel('Swell height m')).toHaveValue('3');
    await rate(page).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.manual')).toContainText('Using your own conditions');
    /* The top spot is the headline; the list holds the rest. */
    await expect(badges(page)).toHaveCount(SPOTS.length - 1);
    /* Each card's badge is the engine's window level for exactly the typed values (3 hours from 10:00 UTC, tide rising). */
    const ctx: CondCtx = { source: 'manual', live: null, warnings: [], gps: null,
      manual: { sst: 19, waveH: 3, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 } };
    const want = rankSpots(Date.UTC(2026, 10, 24, 10), 3, '', ctx, 'rising');
    expect(want.some(r => r.level !== null && r.level >= 2)).toBe(true);
    await expect(page.locator('.headline')).toBeVisible();
    await expect(page.locator('.cards .card .nm')).toHaveText(want.slice(1).map(r => SPOTS.find(s => s.id === r.spot.id)!.name));
    await expect(badges(page)).toHaveText(want.slice(1).map(r => (r.level === null ? 'No forecast' : LEVELS[r.level])));
  });

  test('"Use the forecast again" clears the banner, and only shows with a forecast and manual values', async ({ page }) => {
    await open(page, 'mid');
    const again = page.getByRole('button', { name: 'Use the forecast again' });
    await expect(again).toHaveCount(0);
    await rate(page).click();
    await expect(page.locator('.manual')).toBeVisible();
    await page.getByRole('link', { name: 'About and settings' }).click();
    await again.click();
    await page.getByRole('tab', { name: 'Forecast' }).click();
    await expect(page.locator('.manual')).toHaveCount(0);
    await page.getByRole('link', { name: 'About and settings' }).click();
    await expect(again).toHaveCount(0);
  });

  test('no forecast loaded: no "Use the forecast again" even when manual', async ({ page }) => {
    await open(page, 'offline');
    await rate(page).click();
    await page.getByRole('link', { name: 'About and settings' }).click();
    await expect(page.getByRole('button', { name: 'Use the forecast again' })).toHaveCount(0);
  });

  test('the tide choice applies at once, and "Use computed tide" clears it', async ({ page }) => {
    await open(page, 'mid');
    const computed = page.getByRole('button', { name: 'Use computed tide' });
    await expect(computed).toHaveCount(0);
    await page.getByLabel('Tide').selectOption('low');
    await expect(computed).toBeVisible();
    await expect(page.locator('.manual')).toHaveCount(0);
    await computed.click();
    await expect(computed).toHaveCount(0);
  });

  test('without a sea temperature the spots are still rated', async ({ page }) => {
    await open(page, 'offline');
    await page.getByLabel('Sea temp °C').fill('');
    await rate(page).click();
    await expect(badges(page)).toHaveCount(SPOTS.length - 1);
    for (const b of await badges(page).all()) await expect(b).not.toHaveText('No forecast');
    await page.locator('.cards .card').first().click();
    await expect(page.locator('main')).toContainText('temperature unknown');
  });

  test('an empty swell height disables Rate and says why', async ({ page }) => {
    await open(page, 'offline');
    await page.getByLabel('Swell height m').fill('');
    await expect(rate(page)).toBeDisabled();
    await expect(page.getByRole('status').filter({ hasText: 'Enter a swell height to rate the spots.' })).toBeVisible();
    await page.getByLabel('Swell height m').fill('1.2');
    await expect(rate(page)).toBeEnabled();
  });

  test('stays inside 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, 'mid');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const l of await page.locator('input:not([type=radio]), select, button').all()) {
      if (await l.isVisible()) expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    }
  });
});

test.describe('about: how it works and theme', () => {
  test('lists the ratings, with the multiplied score and no temperature gate', async ({ page }) => {
    await open(page, 'offline');
    const how = page.getByRole('region', { name: 'How the ratings and scores work' });
    await expect(how.getByRole('listitem')).toHaveCount(14);
    const t = (await how.textContent()) ?? '';
    expect(t).toContain('multiplied');
    expect(t).not.toContain('cap the total');
    expect(t).toContain('Days further out are shown fainter because the forecast is less certain there.');
    expect(t).not.toContain('forecast run');
    expect(t).toContain('Warning times are read as UTC, which is inferred from IPMA\'s feed and not stated in its documentation.');
    /* What a reader sees once the section is open. */
    await how.locator('summary', { hasText: 'Default limits' }).click();
    await expect(how.locator('#limitsline')).toBeVisible();
    await expect(how.locator('#limitsline')).toContainText('Unsafe: waves');
    await expect(how.locator('#limitsline')).toContainText('After dark every wave limit is 0.3 m lower, scaled up for long swell by the same period factor as the height.');
    await expect(how.locator('#limitsline')).toContainText('wind force from 7');
    await how.locator('summary', { hasText: 'Sources' }).click();
    await expect(how.getByRole('link', { name: 'Open-Meteo' })).toHaveAttribute('rel', 'noopener');
    await how.locator('summary', { hasText: 'Tide' }).click();
    await expect(how.getByRole('link', { name: 'TICON-4' })).toHaveAttribute('target', '_blank');
  });

  test('each topic is a titled section; only the first is open on load', async ({ page }) => {
    await open(page, 'offline');
    const how = page.getByRole('region', { name: 'How the ratings and scores work' });
    const sums = how.locator('details > summary');
    await expect(sums).toHaveText(['Fishability', 'Waves and shelter', 'Wind', 'Official warnings', 'Default limits',
      'Where the forecast comes from', 'Fish scores', 'How spots are ordered', 'Colours', 'This week',
      'When there is no forecast', 'Pictures and the moon', 'Tide', 'Sources']);
    expect(await how.locator('details').evaluateAll(els => els.map(e => (e as HTMLDetailsElement).open))).toEqual([true, ...Array(13).fill(false)]);
    /* The safety caveat reads at once; the rest stay folded. */
    await expect(how.getByText('Look at the sea before you go down, and more so at night.')).toBeVisible();
    await expect(how.locator('#limitsline')).toBeHidden();
    for (const s of await sums.all()) expect((await s.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test('opening "Default limits" shows the limits text, and closing it hides it again', async ({ page }) => {
    await open(page, 'offline');
    const how = page.getByRole('region', { name: 'How the ratings and scores work' });
    const limits = how.locator('summary', { hasText: 'Default limits' });
    await limits.click();
    await expect(how.locator('#limitsline')).toBeVisible();
    await expect(how.locator('#limitsline')).toHaveText(/^The limits used by default: Unsafe: waves from /);
    /* Opening one leaves the others as they were. */
    expect(await how.locator('details[open]').count()).toBe(2);
    await limits.press('Enter');
    await expect(how.locator('#limitsline')).toBeHidden();
  });

  test('the body text wraps at about 70 characters on a wide screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, 'offline');
    /* A long section, so the short last line hardly counts. */
    await page.locator('.howto summary', { hasText: 'Fish scores' }).click();
    const w = await page.locator('.howto details[open] p').last().evaluate(e => {
      const r = document.createRange(); r.selectNodeContents(e);
      /* Characters per line: the text's length over the number of lines it takes. */
      const lines = new Set(Array.from(r.getClientRects()).map(x => Math.round(x.top))).size;
      return (e.textContent ?? '').length / lines;
    });
    expect(w).toBeGreaterThan(60);
    expect(w).toBeLessThan(80);
  });

  test('the back link returns to Home, stepping back in history when Home opened About', async ({ page }) => {
    await mockNetwork(page, 'mid');
    await freeze(page, NOV);
    await savedForecast(page, 'mid', Date.UTC(2026, 10, 24, 9, 30));
    await page.goto('./#/');
    await page.getByRole('link', { name: 'About and settings' }).click();
    await expect(page).toHaveURL(/#\/about$/);
    const n = await page.evaluate(() => history.length);
    const back = page.getByRole('link', { name: 'Forecast' }).and(page.locator('a.back'));
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(page).toHaveURL(/#\/$/);
    /* It stepped back rather than adding an entry. */
    expect(await page.evaluate(() => history.length)).toBe(n);
    await page.goForward();
    await expect(page).toHaveURL(/#\/about$/);
  });

  test('opened directly, the back link goes to Home; the title matches the other screens', async ({ page }) => {
    await open(page, 'offline');
    await expect(page.getByRole('heading', { level: 2, name: 'About' })).toHaveCSS('font-size', '24px');
    await page.getByRole('link', { name: 'Forecast' }).and(page.locator('a.back')).click();
    await expect(page).toHaveURL(/#\/$/);
  });

  test('theme is a three-way radio group and is saved', async ({ page }) => {
    await open(page, 'offline');
    const g = page.getByRole('radiogroup', { name: 'Theme' }).or(page.getByRole('group', { name: 'Theme' }));
    await expect(g.getByRole('radio')).toHaveCount(3);
    for (const n of ['System', 'Light', 'Dark']) await expect(g.getByRole('radio', { name: n })).toBeVisible();
    await page.getByRole('radio', { name: 'Light' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});
