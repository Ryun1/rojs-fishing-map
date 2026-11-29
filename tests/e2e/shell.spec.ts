import { expect, test } from '@playwright/test';
import { freeze, mockNetwork, savedForecast } from './fixtures';

const TABS = [
  { name: 'Forecast', hash: '#/', heading: 'Forecast' },
  { name: 'Fish', hash: '#/fish', heading: 'Fish' },
  { name: 'Week', hash: '#/week', heading: 'Week' },
  { name: 'About', hash: '#/about', heading: 'About' },
];

test.describe('tabs', () => {
  test.beforeEach(async ({ page }) => { await mockNetwork(page, 'offline'); });

  test('show one screen at a time and set the hash', async ({ page }) => {
    await page.goto('app.html');
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(4);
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

  test('arrow keys move focus along the tabs and Enter opens one', async ({ page }) => {
    await page.goto('app.html');
    await page.getByRole('tab', { name: 'Forecast' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Fish' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'About' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/about$/);
    await expect(page.getByRole('tab', { name: 'About' })).toHaveAttribute('tabindex', '0');
    await expect(page.getByRole('tab', { name: 'Forecast' })).toHaveAttribute('tabindex', '-1');
  });

  test('back returns to the previous tab, and old hashes still open their screen', async ({ page }) => {
    await page.goto('app.html#about');
    await expect(page.getByRole('tabpanel').getByRole('heading', { level: 2 })).toHaveText('About');
    await page.getByRole('tab', { name: 'Week' }).click();
    await expect(page).toHaveURL(/#\/week$/);
    await page.goBack();
    await expect(page.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('status pill', () => {
  test('reads Forecast loaded HH:MM when fresh', async ({ page }) => {
    await freeze(page, '2026-11-24T10:00:00Z');
    await mockNetwork(page, 'calm');
    await page.goto('app.html');
    const s = page.locator('#status');
    await expect(s.locator('.st')).toHaveText('Forecast loaded 09:00');
    await expect(s).not.toHaveClass(/\bstale\b/);
  });

  test('marks a forecast 24 h or more old as stale', async ({ page }) => {
    /* Saved Mon 23 Nov 10:00 Azores (11:00 UTC), opened 30 h later with no connection. */
    await freeze(page, '2026-11-24T17:00:00Z');
    await savedForecast(page, 'calm', Date.UTC(2026, 10, 23, 11));
    await mockNetwork(page, 'offline');
    await page.goto('app.html');
    const s = page.locator('#status');
    await expect(s.locator('.st')).toHaveText('Forecast from Mon 10:00, 30 h old');
    await expect(s).toHaveClass(/\bstale\b/);
    await expect(page.getByText('Could not reach Open-Meteo, so the forecast saved on this phone 30 h ago is shown.')).toBeVisible();
  });

  test('says there is no forecast when offline with nothing saved', async ({ page }) => {
    await mockNetwork(page, 'offline');
    await page.goto('app.html');
    await expect(page.locator('#status .st')).toHaveText('No forecast');
    await expect(page.getByText('Could not reach Open-Meteo. Check your connection, or enter conditions by hand under About.')).toBeVisible();
  });

  test('keeps focus while the store refreshes', async ({ page }) => {
    await freeze(page, '2026-11-24T10:00:00Z');
    await mockNetwork(page, 'calm');
    await page.goto('app.html');
    const s = page.locator('#status');
    await expect(s.locator('.st')).toHaveText('Forecast loaded 09:00');
    await s.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Forecast updated: wind and waves for the next 7 days.')).toBeVisible();
    await expect(s).toBeFocused();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('status');
  });
});

test.describe('theme', () => {
  test.beforeEach(async ({ page }) => { await mockNetwork(page, 'offline'); });

  test('Dark in About applies data-theme and survives a reload', async ({ page }) => {
    await page.goto('app.html#/about');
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
      await page.goto('app.html#/about');
      await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();
      await expect(page.locator('html')).not.toHaveAttribute('data-theme');
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(12, 24, 30)');
    });
  });

  test.describe('System follows a light colour scheme', () => {
    test.use({ colorScheme: 'light' });
    test('light', async ({ page }) => {
      await page.goto('app.html#/about');
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(237, 241, 242)');
    });
  });
});
