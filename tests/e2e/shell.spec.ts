import { expect, test } from '@playwright/test';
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
  for (const width of [390, 360]) {
    test('stays one line at ' + width + ' px', async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await freeze(page, '2026-11-24T10:00:00Z');
      await mockNetwork(page, 'calm');
      await page.goto('./');
      await expect(page.locator('#status .st')).toHaveText('Forecast 09:00');
      const h1 = await page.locator('header h1').boundingBox();
      const pill = await page.locator('#status').boundingBox();
      /* 26 px type at line-height 1: one line is 26 px tall. */
      expect(h1!.height).toBeLessThanOrEqual(27);
      expect(pill!.height).toBeLessThanOrEqual(46);
      const about = await page.getByRole('link', { name: 'About and settings' }).boundingBox();
      expect(about!.width).toBeGreaterThanOrEqual(44);
      expect(about!.height).toBeGreaterThanOrEqual(44);
      expect(h1!.x + h1!.width).toBeLessThanOrEqual(about!.x);
      expect(about!.x + about!.width).toBeLessThanOrEqual(pill!.x);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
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
