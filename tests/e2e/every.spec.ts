import { expect, test } from '@playwright/test';
import { SPECIES, SPOTS } from '../../src/engine/data';
import { freeze, mockNetwork } from './fixtures';

/* Every spot and every fish opens with no page error or console error. */
test('every spot and every fish opens without errors', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await mockNetwork(page, 'mid');
  await freeze(page, '2026-11-24T11:00:00Z');
  await page.goto('./?test');
  await expect(page.locator('.cards .card')).toHaveCount(SPOTS.length - 1);
  for (const s of SPOTS) {
    await page.goto('./?test#/spot/' + s.id);
    await expect(page.getByRole('heading', { level: 1, name: new RegExp('^' + s.name) })).toBeVisible();
    /* Every species is reachable: the list shows the likely ones, and Show all the rest. */
    const all = page.locator('.spot .fish button.allfish');
    await expect(all).toHaveText('Show all ' + SPECIES.length + ' fish');
    expect(await page.locator('.fishrow').count()).toBeLessThan(SPECIES.length);
    await all.click();
    await expect(all).toHaveText('Show fewer fish');
    await expect(page.locator('.fishrow')).toHaveCount(SPECIES.length);
  }
  for (const sp of SPECIES) {
    await page.goto('./?test#/fish/' + sp.id);
    await expect(page.getByRole('heading', { level: 2, name: sp.name })).toBeVisible();
    await expect(page.locator('.fishdetail .pic')).toHaveCount(1);
    await expect(page.locator('.fishdetail .bestnow')).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});
