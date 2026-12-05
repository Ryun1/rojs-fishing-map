import { expect, test, type Page } from '@playwright/test';
import { freeze, mockNetwork, savedForecast } from './fixtures';

const TABS = [
  { name: 'Forecast', hash: '#/', heading: 'Forecast' },
  { name: 'Fish', hash: '#/fish', heading: 'Fish' },
];

test.describe('tabs', () => {
  test.beforeEach(async ({ page }) => { await mockNetwork(page, 'offline'); });

  test('show one screen at a time and set the hash', async ({ page }) => {
    await page.goto('./');
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(2);
    for (const t of [...TABS.slice(1), TABS[0]]) {
      await page.getByRole('tab', { name: t.name }).click();
      await expect(page).toHaveURL(new RegExp(t.hash.replace('/', '\\/') + '$'));
      await expect(page.getByRole('tab', { name: t.name })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('[role=tab][aria-selected=true]')).toHaveCount(1);
      const panel = page.getByRole('tabpanel');
      await expect(panel).toHaveCount(1);
      await expect(panel.getByRole('heading', { level: 2 })).toHaveText(t.heading);
    }
  });

  test('arrow keys, Home and End move focus and open the tab, as legacy', async ({ page }) => {
    await page.goto('./');
    const tab = (name: string) => page.getByRole('tab', { name });
    const opened = async (name: string, hash: RegExp) => {
      await expect(tab(name)).toBeFocused();
      await expect(tab(name)).toHaveAttribute('aria-selected', 'true');
      await expect(tab(name)).toHaveAttribute('tabindex', '0');
      await expect(page.locator('[role=tab][tabindex="0"]')).toHaveCount(1);
      await expect(page).toHaveURL(hash);
    };
    await tab('Forecast').focus();
    await page.keyboard.press('ArrowRight');
    await opened('Fish', /#\/fish$/);
    await page.keyboard.press('End');
    await opened('Fish', /#\/fish$/);
    await page.keyboard.press('ArrowRight');
    await opened('Forecast', /#\/$/);
    await page.keyboard.press('ArrowLeft');
    await opened('Fish', /#\/fish$/);
    await page.keyboard.press('Home');
    await opened('Forecast', /#\/$/);
  });

  test('About opens from the top bar link and Week has no tab', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('tab')).toHaveCount(2);
    const link = page.getByRole('link', { name: 'About and settings' });
    expect((await link.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page).toHaveURL(/#\/about$/);
    const panel = page.getByRole('tabpanel');
    await expect(panel.getByRole('heading', { level: 2 })).toHaveText('About');
    await expect(panel).toHaveAttribute('aria-label', 'About');
    await expect(page.locator('[role=tab][aria-selected=true]')).toHaveCount(0);
    await expect(page.locator('[role=tab][tabindex="0"]')).toHaveCount(1);
    await expect(page.getByRole('tab', { name: 'Forecast' })).toHaveAttribute('tabindex', '0');
    await page.goto('./#/week');
    await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-label', 'This week');
    await expect(page.locator('[role=tab][aria-selected=true]')).toHaveCount(0);
  });

  test('back returns to the previous screen, and old hashes still open their screen', async ({ page }) => {
    await page.goto('./#about');
    await expect(page.getByRole('tabpanel').getByRole('heading', { level: 2 })).toHaveText('About');
    await page.goto('./#seasons');
    await expect(page.getByRole('tab', { name: 'Fish' })).toHaveAttribute('aria-selected', 'true');
    await page.goBack();
    await expect(page.getByRole('tabpanel').getByRole('heading', { level: 2 })).toHaveText('About');
  });
});

test.describe('status pill', () => {
  test('reads Forecast loaded HH:MM when fresh', async ({ page }) => {
    await freeze(page, '2026-11-24T10:00:00Z');
    await mockNetwork(page, 'calm');
    await page.goto('./');
    const s = page.locator('#status');
    await expect(s.locator('.st')).toHaveText('Forecast 09:00');
    await expect(s).toHaveAttribute('aria-label', 'Forecast 09:00. Forecast loaded 09:00. Refresh the forecast');
    await expect(s).toHaveAttribute('title', 'Forecast loaded 09:00');
    await expect(s).not.toHaveClass(/\bstale\b/);
  });

  test('marks a forecast 24 h or more old as stale', async ({ page }) => {
    /* Saved Mon 23 Nov 10:00 Azores (11:00 UTC), opened 30 h later with no connection. */
    await freeze(page, '2026-11-24T17:00:00Z');
    await savedForecast(page, 'calm', Date.UTC(2026, 10, 23, 11));
    await mockNetwork(page, 'offline');
    await page.goto('./');
    const s = page.locator('#status');
    await expect(s.locator('.st')).toHaveText('Forecast 30 h old');
    await expect(s).toHaveAttribute('aria-label', 'Forecast 30 h old. Forecast from Mon 10:00, 30 h old. Refresh the forecast');
    await expect(s).toHaveAttribute('title', 'Forecast from Mon 10:00, 30 h old');
    await expect(s).toHaveClass(/\bstale\b/);
    await expect(page.locator('.banner').getByText('Could not reach Open-Meteo, so the forecast saved on this phone 30 h ago is shown.')).toBeVisible();
    await expect(page.locator('.banner')).toHaveClass(/\bwarn\b/);
  });

  test('says there is no forecast when offline with nothing saved', async ({ page }) => {
    await mockNetwork(page, 'offline');
    await page.goto('./');
    await expect(page.locator('#status .st')).toHaveText('No forecast');
    await expect(page.locator('#status')).toHaveAttribute('aria-label', 'No forecast. Refresh the forecast');
    await expect(page.locator('.banner').getByText('Could not reach Open-Meteo. Check your connection, or enter conditions by hand under About.')).toBeVisible();
  });

  test('keeps focus while the store refreshes', async ({ page }) => {
    await freeze(page, '2026-11-24T10:00:00Z');
    await mockNetwork(page, 'calm');
    await page.goto('./');
    const s = page.locator('#status');
    await expect(s.locator('.st')).toHaveText('Forecast 09:00');
    await s.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.banner').getByText('Forecast updated: wind and waves for the next 7 days.')).toBeVisible();
    await expect(s).toBeFocused();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('status');
  });
});

test.describe('status pill during a load', () => {
  test('a press while the automatic load runs does nothing and keeps focus', async ({ page }) => {
    await freeze(page, '2026-11-24T10:00:00Z');
    let release = (): void => {};
    const gate = new Promise<void>(r => { release = r; });
    const net = await mockNetwork(page, 'calm', [], { gate });
    await page.goto('./');
    const s = page.locator('#status');
    await expect(s.locator('.st')).toHaveText('Loading…');
    await expect(s).toHaveAttribute('aria-disabled', 'true');
    await expect(s).toHaveAccessibleName('Loading the forecast');
    await s.focus();
    await page.keyboard.press('Enter');
    await expect(s).toBeFocused();
    await expect(page.locator('.banner')).toHaveCount(0);
    release();
    await expect(s.locator('.st')).toHaveText('Forecast 09:00');
    await expect(s).toBeFocused();
    await expect(page.locator('.banner')).toHaveCount(0);
    expect(net.hits()).toBe(1);
  });
});

test.describe('top bar', () => {
  type Box = { x: number; y: number; width: number; height: number };
  const apart = (a: Box, b: Box): boolean =>
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

  /* A fresh forecast, and the widest the pill gets: a saved forecast is kept up to 7 days, so three-digit hours.
     (At 320 px an "h old" pill drops to a line of its own under the title rather than cover it.) */
  const STATES = [
    { pill: 'Forecast 09:00', setup: async (page: Page) => { await freeze(page, '2026-11-24T10:00:00Z'); await mockNetwork(page, 'calm'); } },
    { pill: 'Forecast 160 h old', setup: async (page: Page) => {
      await freeze(page, '2026-11-30T15:00:00Z');
      await savedForecast(page, 'calm', Date.UTC(2026, 10, 23, 23));
      await mockNetwork(page, 'offline');
    } },
  ];

  for (const width of [320, 390]) {
    for (const st of STATES) {
      test(`title, About and the pill don't overlap at ${width} px with "${st.pill}"`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await st.setup(page);
        await page.goto('./');
        await expect(page.locator('#status .st')).toHaveText(st.pill);
        const h1 = page.locator('header h1');
        const title = (await h1.boundingBox())!;
        const about = (await page.getByRole('link', { name: 'About and settings' }).boundingBox())!;
        const pill = (await page.locator('#status').boundingBox())!;
        expect(apart(title, about)).toBe(true);
        expect(apart(title, pill)).toBe(true);
        expect(apart(about, pill)).toBe(true);
        /* Not cut off: the title's text fits its box, at 20 px or more. */
        expect(await h1.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
        expect(parseFloat(await h1.evaluate(e => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(20);
        expect(about.width).toBeGreaterThanOrEqual(44);
        expect(about.height).toBeGreaterThanOrEqual(44);
        expect(pill.height).toBeGreaterThanOrEqual(44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
  }

  test('has no eyebrow, and its content lines up with main\'s 880 px column on a wide screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await freeze(page, '2026-11-24T10:00:00Z');
    await mockNetwork(page, 'calm');
    await page.goto('./');
    await expect(page.locator('header')).not.toContainText('Pico, Azores');
    await expect(page.locator('header h1')).toHaveText('Pico Fishing Forecast');
    const header = (await page.locator('header.top').boundingBox())!;
    const main = (await page.locator('main').boundingBox())!;
    const title = (await page.locator('header h1').boundingBox())!;
    const pill = (await page.locator('#status').boundingBox())!;
    expect(header.width).toBe(1280);
    expect(main.width).toBe(880);
    /* The screens inset their content 16 px inside main; the bar does the same. */
    expect(title.x).toBeCloseTo(main.x + 16, 0);
    expect(pill.x + pill.width).toBeCloseTo(main.x + main.width - 16, 0);
  });
});

test.describe('theme', () => {
  test.beforeEach(async ({ page }) => { await mockNetwork(page, 'offline'); });

  test('Dark in About applies data-theme and survives a reload', async ({ page }) => {
    await page.goto('./#/about');
    await page.getByRole('radio', { name: 'Dark' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(12, 24, 30)');
    await page.getByRole('radio', { name: 'System' }).check();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  });

  test.describe('System follows a dark colour scheme', () => {
    test.use({ colorScheme: 'dark' });
    test('dark', async ({ page }) => {
      await page.goto('./#/about');
      await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();
      await expect(page.locator('html')).not.toHaveAttribute('data-theme');
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(12, 24, 30)');
    });
  });

  test.describe('System follows a light colour scheme', () => {
    test.use({ colorScheme: 'light' });
    test('light', async ({ page }) => {
      await page.goto('./#/about');
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(237, 241, 242)');
    });
  });
});
