import { expect, test } from '@playwright/test';

test('renders the heading', async ({ page }) => {
  await page.goto('/app.html');
  await expect(page.getByRole('heading', { name: 'Pico Fishing Forecast' })).toBeVisible();
});
