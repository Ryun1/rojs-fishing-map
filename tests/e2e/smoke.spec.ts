import { expect, test } from '@playwright/test';

test('renders the heading', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Pico Fishing Forecast' })).toBeVisible();
});
