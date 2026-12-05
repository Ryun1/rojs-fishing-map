import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { sunTimes } from '../../src/engine/sky';
import { freeze, mockNetwork } from './fixtures';

/* Time bar keyboard-step budget in ms (default one 60 Hz frame); override with PERF_STEP_MS. */
const STEP_BUDGET_MS = Number(process.env.PERF_STEP_MS) || 16;

/* The presets row (Now, Dawn, Dusk, Tomorrow, Other time… and the readout), and the full time bar that "Other time…"
   opens under it. */
const presets = (page: Page) => page.locator('.presets');
const bar = (page: Page) => page.getByRole('region', { name: 'When' });
const readout = (page: Page) => presets(page).locator('.readout');
const slider = (page: Page) => bar(page).getByRole('slider');
const otherBtn = (page: Page) => page.getByRole('button', { name: 'Other time…' });
async function other(page: Page): Promise<void> {
  await otherBtn(page).click();
  await expect(bar(page)).toBeVisible();
}
const hhmm = (m: number): string => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

/* 10:00 UTC on 24 Nov is 09:00 in the Azores (UTC-1 in winter). */
const NOV = '2026-11-24T10:00:00Z';

async function open(page: Page, iso = NOV, kind: 'mid' | 'offline' = 'mid'): Promise<void> {
  await mockNetwork(page, kind);
  await freeze(page, iso);
  await page.goto('./');
  if (kind !== 'offline') await expect(page.locator('#status')).toContainText('Forecast');
}

for (const tz of ['Europe/London', 'America/New_York']) {
  test.describe(`Azores time on a phone set to ${tz}`, () => {
    test.use({ timezoneId: tz });
    test('winter is UTC-1 and summer UTC+0', async ({ page }) => {
      await open(page, NOV, 'offline');
      await expect(readout(page)).toHaveText('Tue 24 Nov · 09:00–12:00');
      await page.clock.setSystemTime(new Date('2026-07-01T10:00:00Z'));
      await page.reload();
      await expect(readout(page)).toHaveText('Wed 1 Jul · 10:00–13:00');
    });
  });
}

test.describe('time bar', () => {
  test('Now is pressed while following now, until the time changes', async ({ page }) => {
    await open(page);
    const now = presets(page).getByRole('button', { name: 'Now', exact: true });
    await expect(now).toHaveAttribute('aria-pressed', 'true');
    await other(page);
    await slider(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(now).toHaveAttribute('aria-pressed', 'false');
    await now.click();
    await expect(now).toHaveAttribute('aria-pressed', 'true');
    await expect(readout(page)).toHaveText('Tue 24 Nov · 09:00–12:00');
    await expect(page.locator('#announce')).toHaveText(/^Tue 24 Nov 09:00, (Good|Fair|Poor|Unsafe) at [A-Z]/);
  });

  test('Other time… opens the full time bar under the presets; Escape closes it and returns focus', async ({ page }) => {
    await open(page);
    await expect(otherBtn(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(bar(page)).toHaveCount(0);
    await other(page);
    await expect(otherBtn(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(bar(page).getByRole('group', { name: 'Day' })).toBeVisible();
    await expect(bar(page).getByRole('button', { name: /^3 h$/ })).toBeVisible();
    await slider(page).focus();
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
    await expect(otherBtn(page)).toBeFocused();
    await expect(otherBtn(page)).toHaveAttribute('aria-expanded', 'false');
    /* A second tap closes it too. */
    await other(page);
    await otherBtn(page).click();
    await expect(bar(page)).toHaveCount(0);
  });

  test('Tomorrow sets a 3 h window from tomorrow\'s dawn', async ({ page }) => {
    await open(page, '2026-11-24T14:00:00Z');
    const spots = JSON.parse(readFileSync('data/spots.json', 'utf8')).spots as { id: string; lat: number; lon: number }[];
    const m = spots.filter(s => s.id === 'madalena')[0], sun = sunTimes(2026, 11, 25, m.lat, m.lon);
    const dawn = Math.max(0, Math.floor((sun.rise - 60) / 15) * 15);
    /* A 2 h window first, so Tomorrow is seen to set 3 h. */
    await other(page);
    await bar(page).getByRole('button', { name: /^3 h$/ }).click();
    await page.getByRole('dialog', { name: 'Date and window' }).getByRole('radio', { name: '2 h' }).check();
    await page.keyboard.press('Escape');
    await expect(readout(page)).toHaveText('Tue 24 Nov · 13:00–15:00');
    await presets(page).getByRole('button', { name: 'Tomorrow' }).click();
    await expect(readout(page)).toHaveText(/^Wed 25 Nov/);
    await expect(readout(page)).toHaveText(`Wed 25 Nov · ${hhmm(dawn)}–${hhmm(dawn + 180)}`);
    await expect(presets(page).getByRole('button', { name: 'Now', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#announce')).toHaveText(new RegExp(`^Wed 25 Nov ${hhmm(dawn)}, (Good|Fair|Poor|Unsafe) at [A-Z]`));
    await expect(page.locator('#announce')).toHaveText(await slider(page).getAttribute('aria-valuetext') ?? 'x');
  });

  test('the presets row has no horizontal scroll at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    for (const name of ['Now', 'Dawn', 'Dusk', 'Tomorrow', 'Other time…']) {
      const b = (await presets(page).getByRole('button', { name, exact: true }).boundingBox())!;
      expect(b.x, name).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, name).toBeLessThanOrEqual(360);
    }
    const r = (await readout(page).boundingBox())!;
    expect(r.x + r.width).toBeLessThanOrEqual(360);
    /* Still none with a window that ends the next day, and with the full bar open. */
    await presets(page).getByRole('button', { name: 'Dusk' }).click();
    await other(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('arrow keys move the time by 30 min, PageUp by 3 h, Home and End to the day ends', async ({ page }) => {
    await open(page);
    await other(page);
    const s = slider(page);
    await expect(s).toHaveAttribute('aria-valuemin', '0');
    await expect(s).toHaveAttribute('aria-valuemax', '47');
    await expect(s).toHaveAttribute('aria-valuenow', '18');
    await s.focus();
    await page.keyboard.press('ArrowRight');
    await expect(readout(page)).toHaveText('Tue 24 Nov · 09:30–12:30');
    await expect(s).toHaveAttribute('aria-valuenow', '19');
    await expect(s).toHaveAttribute('aria-valuetext', /^Tue 24 Nov 09:30, (Good|Fair|Poor|Unsafe) at [A-Z]/);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(readout(page)).toHaveText('Tue 24 Nov · 08:30–11:30');
    await page.keyboard.press('PageUp');
    await expect(readout(page)).toHaveText('Tue 24 Nov · 11:30–14:30');
    await page.keyboard.press('Home');
    await expect(readout(page)).toHaveText('Tue 24 Nov · 00:00–03:00');
    await page.keyboard.press('End');
    await expect(readout(page)).toHaveText(/^Tue 24 Nov · 23:30–02:30$/);
  });

  test('tapping a day chip keeps the time of day', async ({ page }) => {
    await open(page);
    await other(page);
    const chips = bar(page).getByRole('group', { name: 'Day' }).getByRole('button');
    await expect(chips).toHaveCount(7);
    await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.first()).toContainText('Today');
    await slider(page).focus();
    await page.keyboard.press('ArrowRight');
    await chips.nth(2).click();
    await expect(readout(page)).toHaveText('Thu 26 Nov · 09:30–12:30');
    await expect(page.locator('#announce')).toHaveText(/^Thu 26 Nov 09:30, /);
    await expect(chips.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.first()).toHaveAttribute('aria-pressed', 'false');
    /* Arrow keys move between the chips; the pressed one is the single tab stop. */
    await expect(bar(page).locator('.days [tabindex="0"]')).toHaveCount(1);
    await chips.nth(2).focus();
    await page.keyboard.press('ArrowRight');
    await expect(chips.nth(3)).toBeFocused();
    /* Arrow to the fourth chip, then pick the sixth: only the sixth is a tab stop. */
    await page.keyboard.press('ArrowRight');
    await expect(chips.nth(4)).toBeFocused();
    await chips.nth(5).click();
    await expect(chips.nth(5)).toHaveAttribute('aria-pressed', 'true');
    await expect(bar(page).locator('.days [tabindex="0"]')).toHaveCount(1);
    await expect(chips.nth(5)).toHaveAttribute('tabindex', '0');
    /* Now returns to the current time and says so. */
    await presets(page).getByRole('button', { name: 'Now', exact: true }).click();
    await expect(page.locator('#announce')).toHaveText(/^Tue 24 Nov 09:00, /);
    await expect(chips.first()).toHaveAttribute('tabindex', '0');
    await expect(bar(page).locator('.days [tabindex="0"]')).toHaveCount(1);
  });

  test('day chips show the best level per part of the day; neutral with no forecast', async ({ page }) => {
    await open(page);
    await other(page);
    const segs = bar(page).locator('.days .seg');
    await expect(segs).toHaveCount(21);
    await expect(bar(page).locator('.days .seg.lx')).toHaveCount(0);
    await expect(bar(page).locator('.cells .cell.lx')).toHaveCount(0);
    await expect(bar(page).getByRole('group', { name: 'Day' }).getByRole('button').first()).toHaveAccessibleName(/^Today 24 Nov, morning (Good|Fair|Poor|Unsafe), afternoon/);
  });

  test('with no forecast the bars and the strip are neutral', async ({ page }) => {
    await open(page, NOV, 'offline');
    await other(page);
    await expect(bar(page).locator('.days .seg.lx')).toHaveCount(21);
    await expect(bar(page).locator('.cells .cell')).toHaveCount(48);
    await expect(bar(page).locator('.cells .cell.lx')).toHaveCount(48);
    await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Tue 24 Nov 09:00, no forecast');
  });

  test('25 October has 50 steps, and 00:00 and 00:30 come twice', async ({ page }) => {
    await open(page, '2026-10-25T12:00:00Z', 'offline');
    await other(page);
    const s = slider(page);
    await expect(s).toHaveAttribute('aria-valuemax', '49');
    await s.focus();
    await page.keyboard.press('Home');
    const seen: string[] = [];
    for (let k = 0; k < 5; k++) {
      const v = await s.getAttribute('aria-valuetext');
      seen.push((v ?? '').replace(/^Sun 25 Oct (\d\d:\d\d), no forecast$/, '$1'));
      await page.keyboard.press('ArrowRight');
    }
    /* The Azores go from UTC+0 to UTC-1 at 01:00 UTC, which is 01:00 local, so the clock goes back to 00:00. */
    expect(seen).toEqual(['00:00', '00:30', '00:00', '00:30', '01:00']);
    await page.keyboard.press('End');
    await expect(s).toHaveAttribute('aria-valuenow', '49');
    await expect(s).toHaveAttribute('aria-valuetext', 'Sun 25 Oct 23:30, no forecast');
  });

  test('Dawn and Dusk start a 3 h window before sunrise and sunset, as legacy', async ({ page }) => {
    await open(page);
    await other(page);
    const spots = JSON.parse(readFileSync('data/spots.json', 'utf8')).spots as { id: string; lat: number; lon: number }[];
    const m = spots.filter(s => s.id === 'madalena')[0], sun = sunTimes(2026, 11, 24, m.lat, m.lon);
    const dawn = Math.max(0, Math.floor((sun.rise - 60) / 15) * 15), dusk = Math.max(0, Math.floor((sun.set - 120) / 15) * 15);
    await presets(page).getByRole('button', { name: 'Dawn' }).click();
    await expect(readout(page)).toHaveText(`Tue 24 Nov · ${hhmm(dawn)}–${hhmm(dawn + 180)}`);
    /* Buttons say where the time went, in the slider's words. */
    await expect(page.locator('#announce')).toHaveText(new RegExp(`^Tue 24 Nov ${hhmm(dawn)}, (Good|Fair|Poor|Unsafe) at [A-Z]`));
    await expect(page.locator('#announce')).toHaveText(await slider(page).getAttribute('aria-valuetext') ?? 'x');
    await expect(presets(page).getByRole('button', { name: 'Now', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await presets(page).getByRole('button', { name: 'Dusk' }).click();
    await expect(readout(page)).toHaveText(`Tue 24 Nov · ${hhmm(dusk)}–${hhmm(dusk + 180)}`);
  });

  test('the preset the window is shows pressed, one at a time; moving the time any other way un-presses it', async ({ page }) => {
    await open(page);
    const names = ['Now', 'Dawn', 'Dusk', 'Tomorrow'];
    const only = async (pressed: string | null): Promise<void> => {
      for (const name of names) {
        await expect(presets(page).getByRole('button', { name, exact: true }), name).toHaveAttribute('aria-pressed', String(name === pressed));
      }
    };
    await only('Now');
    await presets(page).getByRole('button', { name: 'Dawn' }).click();
    await only('Dawn');
    /* Styled like the pressed Now button. */
    const dawnBg = await presets(page).getByRole('button', { name: 'Dawn' }).evaluate(e => getComputedStyle(e).backgroundColor);
    await presets(page).getByRole('button', { name: 'Dusk' }).click();
    await only('Dusk');
    await other(page);
    await slider(page).focus();
    await page.keyboard.press('ArrowRight');
    await only(null);
    await presets(page).getByRole('button', { name: 'Dawn' }).click();
    await only('Dawn');
    /* A day chip keeps the time of day: un-pressed, unless that is also the preset's start on the new day (Dawn is on a
       15 min step, so it often is). Tomorrow's chip is then the Tomorrow preset, which wins over Dawn. */
    const spots = JSON.parse(readFileSync('data/spots.json', 'utf8')).spots as { id: string; lat: number; lon: number }[];
    const m = spots.filter(s => s.id === 'madalena')[0];
    const dawnOn = (d: number): number => { const sun = sunTimes(2026, 11, d, m.lat, m.lon); return Math.max(0, Math.floor((sun.rise - 60) / 15) * 15); };
    const chips = bar(page).getByRole('group', { name: 'Day' }).getByRole('button');
    await chips.nth(1).click();
    await only(dawnOn(25) === dawnOn(24) ? 'Tomorrow' : null);
    await chips.nth(2).click();
    await only(dawnOn(26) === dawnOn(24) ? 'Dawn' : null);
    await chips.first().click();
    /* Back to today at the same time of day: Dawn again. */
    await only('Dawn');
    /* A different window length always un-presses. */
    await bar(page).getByRole('button', { name: /^3 h$/ }).click();
    await page.getByRole('dialog', { name: 'Date and window' }).getByRole('radio', { name: '2 h' }).check();
    await page.keyboard.press('Escape');
    await only(null);
    await presets(page).getByRole('button', { name: 'Tomorrow' }).click();
    await only('Tomorrow');
    await presets(page).getByRole('button', { name: 'Now', exact: true }).click();
    await only('Now');
    expect(await presets(page).getByRole('button', { name: 'Now', exact: true }).evaluate(e => getComputedStyle(e).backgroundColor)).toBe(dawnBg);
  });

  test('the window popover sets length, closes on Escape, and the length survives a reload', async ({ page }) => {
    await open(page);
    await other(page);
    const trigger = bar(page).getByRole('button', { name: /^3 h$/ });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Any fish')).toHaveCount(0);
    await trigger.click();
    const dlg = page.getByRole('dialog', { name: 'Date and window' });
    await expect(dlg).toBeVisible();
    await expect(page.getByText('Any fish')).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(dlg.getByRole('radio')).toHaveCount(5);
    await dlg.getByRole('radio', { name: '2 h' }).check();
    await expect(readout(page)).toHaveText('Tue 24 Nov · 09:00–11:00');
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    const t2 = bar(page).getByRole('button', { name: /^2 h$/ });
    await expect(t2).toBeFocused();
    /* Escape also closes it while focus is on the trigger. */
    await t2.click();
    await expect(dlg).toBeVisible();
    await t2.focus();
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(t2).toBeFocused();
    await page.reload();
    await other(page);
    await expect(bar(page).getByRole('button', { name: /^2 h$/ })).toBeVisible();
  });

  /* Legacy #f-date: any date, not only the forecast's 7 days. */
  test('the popover picks any date: outside the forecast nothing is rated, but tide, sun, moon and fish still show', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    await other(page);
    await bar(page).getByRole('button', { name: /^3 h$/ }).click();
    const dlg = page.getByRole('dialog', { name: 'Date and window' });
    const date = dlg.getByLabel('Date');
    await expect(date).toHaveValue('2026-11-24');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const db = (await dlg.boundingBox())!;
    expect(db.x + db.width).toBeLessThanOrEqual(360);
    const box = await date.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await date.fill('2027-03-15');
    await expect(readout(page)).toHaveText('Mon 15 Mar · 09:00–12:00');
    /* No day chip is pressed: the strip still shows the forecast's 7 days. */
    const chips = bar(page).getByRole('group', { name: 'Day' }).getByRole('button');
    await expect(chips).toHaveCount(7);
    await expect(bar(page).getByRole('group', { name: 'Day' }).locator('button[aria-pressed="true"]')).toHaveCount(0);
    await expect(chips.first()).toHaveAttribute('tabindex', '0');
    /* Every spot says No forecast; nothing is made up. */
    for (const b of await page.locator('.cards .card .badge').all()) await expect(b).toHaveText('No forecast');
    /* The spot still has its tide, light (with the moon) and fish ranked by season. */
    await page.keyboard.press('Escape');
    await page.locator('.cards .card[data-spot="madalena"]').click();
    await expect(page.locator('.spot .tile .k')).toHaveText(['Tide', 'Light']);
    await expect(page.locator('.spot .tile').filter({ hasText: 'Light' })).toContainText('% lit');
    await expect(page.locator('.spot .fish .fishnote')).toHaveText('No forecast for this time, so the fish are ranked by season alone.');
    await expect(page.locator('.spot .fishrow')).not.toHaveCount(0);
  });

  test('typed values rate a date outside the forecast', async ({ page }) => {
    await mockNetwork(page, 'mid');
    await freeze(page, NOV);
    await page.goto('./?test');
    await expect(page.locator('#status')).toContainText('Forecast');
    await page.evaluate(`window.pico.useManual()`);
    await other(page);
    await bar(page).getByRole('button', { name: /^3 h$/ }).click();
    await page.getByRole('dialog', { name: 'Date and window' }).getByLabel('Date').fill('2027-03-15');
    await expect(readout(page)).toHaveText('Mon 15 Mar · 09:00–12:00');
    for (const b of await page.locator('.cards .card .badge').all()) await expect(b).not.toHaveText('No forecast');
  });

  test('no horizontal scroll at 360 px, and touch targets are 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    await other(page);
    await presets(page).getByRole('button', { name: 'Dawn' }).click();
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(sw).toBeLessThanOrEqual(360);
    /* The pills are 36 px as drawn, with a 44 px hit area that reaches 4 px above and below. */
    for (const name of ['Now', 'Dawn', 'Dusk', 'Tomorrow', 'Other time…']) {
      const hit = await presets(page).getByRole('button', { name, exact: true }).evaluate(el => {
        const r = el.getBoundingClientRect(), cx = r.left + r.width / 2;
        return [Math.round(r.height), el.contains(document.elementFromPoint(cx, r.top - 3)), el.contains(document.elementFromPoint(cx, r.bottom + 3))];
      });
      expect(hit, name).toEqual([36, true, true]);
    }
    const chipBoxes = await bar(page).getByRole('group', { name: 'Day' }).getByRole('button').evaluateAll(els => els.map(e => e.getBoundingClientRect()).map(r => [r.width, r.height]));
    expect(chipBoxes).toHaveLength(7);
    for (const [w, h] of chipBoxes) { expect(w).toBeGreaterThanOrEqual(44); expect(h).toBeGreaterThanOrEqual(44); }
    const trig = await bar(page).getByRole('button', { name: /3 h/ }).boundingBox();
    expect(trig && trig.x + trig.width).toBeLessThanOrEqual(360);
  });

  test('dragging the scrubber moves the time on half-hour boundaries', async ({ page }) => {
    await open(page);
    await other(page);
    const box = await slider(page).boundingBox();
    if (!box) throw new Error('no slider');
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * (12 / 48 + 0.01), y);
    await page.mouse.down();
    await expect(readout(page)).toHaveText('Tue 24 Nov · 06:00–09:00');
    await page.mouse.move(box.x + box.width * (30 / 48 + 0.01), y, { steps: 8 });
    await expect(readout(page)).toHaveText('Tue 24 Nov · 15:00–18:00');
    await page.mouse.up();
    await expect(slider(page)).toHaveCSS('touch-action', 'pan-y');
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });
    test('a tap sets the time; a vertical swipe over the scrubber does not', async ({ page }) => {
      await open(page);
    await other(page);
      const box = await slider(page).boundingBox();
      if (!box) throw new Error('no slider');
      const x = (k: number) => box.x + box.width * (k + 0.5) / 48, y = box.y + box.height / 2;
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', px: number, py: number) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }],
      });
      /* A vertical swipe starting on 15:00 leaves the time at 09:00. */
      await touch('touchStart', x(30), y);
      for (let k = 1; k <= 6; k++) await touch('touchMove', x(30) + 1, y - k * 8);
      await touch('touchEnd', 0, 0);
      await expect(readout(page)).toHaveText('Tue 24 Nov · 09:00–12:00');
      /* The swipe scrolled the page (pan-y), with momentum: wait for it to stop and put the page back, so the slider is
         where `box` says it is. */
      await expect.poll(async () => {
        const a = await page.evaluate(() => scrollY);
        await page.waitForTimeout(150);
        return a === await page.evaluate(() => scrollY);
      }).toBe(true);
      await page.evaluate(() => scrollTo(0, 0));
      await expect.poll(async () => (await slider(page).boundingBox())?.y).toBe(box.y);
      /* A tap on 06:00 sets it. */
      await page.touchscreen.tap(x(12), y);
      await expect(readout(page)).toHaveText('Tue 24 Nov · 06:00–09:00');
      /* A sideways drag moves it. */
      await touch('touchStart', x(12), y);
      for (let k = 1; k <= 6; k++) await touch('touchMove', x(12) + k * (x(20) - x(12)) / 6, y + 1);
      await touch('touchEnd', 0, 0);
      await expect(readout(page)).toHaveText('Tue 24 Nov · 10:00–13:00');
    });
  });

  /* The budget can be raised on a slow or loaded machine with PERF_STEP_MS (see tests/README.md); 16 ms is one frame. */
  test(`20 keyboard steps on the mid forecast take under ${STEP_BUDGET_MS} ms each on average`, async ({ page }) => {
    await open(page);
    await other(page);
    await expect(bar(page).locator('.cells .cell.lx')).toHaveCount(0);
    const avg = await page.evaluate(async () => {
      const s = document.querySelector<HTMLElement>('[role=slider]');
      if (!s) throw new Error('no slider');
      s.focus();
      /* A macrotask yield that browsers don't clamp, so Svelte's microtask flush and the layout are both counted. */
      const yieldTask = () => new Promise<void>(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
      const start = +(s.getAttribute('aria-valuenow') ?? 0);
      s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      await yieldTask();
      let total = 0;
      for (let k = 1; k <= 20; k++) {
        const t0 = performance.now();
        s.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        await yieldTask();
        void document.body.getBoundingClientRect();
        total += performance.now() - t0;
        if (s.getAttribute('aria-valuenow') !== String(k)) throw new Error('step ' + k + ' not applied (from ' + start + ')');
      }
      return total / 20;
    });
    console.log(`time bar: ${avg.toFixed(2)} ms per keyboard step`);
    expect(avg).toBeLessThan(STEP_BUDGET_MS);
  });
});
