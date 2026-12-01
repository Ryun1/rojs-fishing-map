import { expect, test, type Page } from '@playwright/test';
import { SPOTS } from '../../src/engine/data';
import { km } from '../../src/engine/geo';
import { freeze, mockNetwork } from './fixtures';

/* "Use my location" (legacy b-gps): the dot on the map, the nearest spot chosen, and legacy's messages. */

const HERE = { latitude: 38.5245, longitude: -28.3250 }; // just west of São Roque
const button = (page: Page) => page.locator('.mapbox .legend').getByRole('button', { name: 'Use my location' });

async function open(page: Page): Promise<void> {
  await mockNetwork(page, 'mid');
  await freeze(page, '2026-11-24T10:00:00Z');
  await page.goto('./');
  await expect(page.locator('#status')).toContainText('Forecast');
}

test.describe('use my location', () => {
  test.describe('allowed', () => {
    test.use({ geolocation: HERE, permissions: ['geolocation'] });

    test('draws the dot, picks the nearest spot and says how far it is', async ({ page }) => {
      await open(page);
      await expect(page.locator('.map .me')).toHaveCount(0);
      const box = await button(page).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(36);
      await button(page).click();
      const sr = SPOTS.find(s => s.id === 'saoroque')!;
      const d = km({ lat: HERE.latitude, lon: HERE.longitude }, sr);
      await expect(page.locator('.banner')).toContainText(`Nearest spot: São Roque, ${d.toFixed(1)} km away.`);
      await expect(page.locator('.map .me')).toHaveCount(1);
      await expect(page.locator('.map .mk.sel')).toHaveAttribute('data-spot', 'saoroque');
      /* Each card says how far the spot is, as legacy renderSpots did. */
      /* The top spot is the headline, not a card. */
      const top = await page.locator('a.headline.go').getAttribute('data-spot');
      for (const s of SPOTS.filter(x => x.id !== top)) {
        const dk = km({ lat: HERE.latitude, lon: HERE.longitude }, s).toFixed(1);
        await expect(page.locator(`.cards .card[data-spot="${s.id}"] .nm`)).toHaveText(`${s.name} · ${dk} km`);
      }
    });
  });

  test.describe('far away', () => {
    test.use({ geolocation: { latitude: 51.5, longitude: -0.1 }, permissions: ['geolocation'] });

    test('says how far the nearest spot is and does not claim to move sun times', async ({ page }) => {
      await open(page);
      await button(page).click();
      await expect(page.locator('.banner')).toContainText('km from the nearest spot');
      await expect(page.locator('.banner')).not.toContainText('Sun times');
    });
  });

  test.describe('denied', () => {
    test.use({ permissions: [] });

    test('shows the legacy message and draws no dot', async ({ page, context }) => {
      await context.clearPermissions();
      await open(page);
      await button(page).click();
      await expect(page.locator('.banner')).toContainText('Location permission was declined. Allow location for this site in the browser settings, or pick a spot on the map.');
      await expect(page.locator('.map .me')).toHaveCount(0);
      await expect(page.locator('.cards .card .dist')).toHaveCount(0);
    });
  });
});
