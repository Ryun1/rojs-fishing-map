import { expect, test, type Page } from '@playwright/test';
import { SPECIES, SPOTS } from '../../src/engine/data';
import { spotWindow } from '../../src/engine/forecast';
import { spotCond, type CondCtx } from '../../src/engine/conditions';
import { bestTimes, bestTimesParts } from '../../src/engine/text';
import { rankAt, sstNormal, type Score } from '../../src/engine/species';
import { hm, whenAt } from '../../src/engine/time';
import { fishShown } from '../../src/ui/spot';
import { fixtureFor, freeze, mockNetwork, type NetKind } from './fixtures';

/* 11:00 UTC on 24 Nov is 10:00 in the Azores, the time most legacy spot tests use. */
const AT10 = '2026-11-24T11:00:00Z';
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

type Pico = { app: Record<string, unknown> & { manual: Record<string, unknown> }; useManual(): void };
const pico = (page: Page, fn: (p: Pico) => void) => page.evaluate(`(${fn.toString()})(window.pico)`);

async function open(page: Page, kind: NetKind = 'calm', iso = AT10, hash = '#/spot/madalena'): Promise<void> {
  await mockNetwork(page, kind);
  await freeze(page, iso);
  await page.goto('./?test' + hash);
  /* The spot screen has no status pill; a rated badge (or Home's pill) shows the forecast has loaded. */
  if (kind !== 'offline') {
    if (hash.startsWith('#/spot/') && hash !== '#/spot/nowhere') await expect(page.locator('.spot header .badge')).not.toHaveText('No forecast');
    else await expect(page.locator('#status')).toContainText('Forecast');
  }
}

const screen = (page: Page) => page.locator('.spot');
const day = (page: Page) => page.locator('.spot .day');
const daySlider = (page: Page) => page.getByRole('slider', { name: 'Time of day at Madalena' });
const fishBtn = (page: Page, id: string) => page.locator(`.spot .fishrow[data-fish="${id}"]`);
/* The fish list shows the Possible-or-better fish by default; this lists every fish. */
const allFish = (page: Page) => page.locator('.spot .fish button.allfish');
async function showAll(page: Page): Promise<void> {
  await allFish(page).click();
  await expect(allFish(page)).toHaveText('Show fewer fish');
}
const ctxOf = (kind: 'calm' | 'mid' | 'rough'): CondCtx => ({ source: 'live', live: fixtureFor(kind), manual: null, warnings: [], gps: null });
const openWhy = (page: Page) => page.getByRole('button', { name: 'Why this rating?' }).click();
const tile = (page: Page, k: string) => page.locator('.spot .tile').filter({ has: page.locator('.k', { hasText: new RegExp('^' + k + '$') }) });

test.describe('spot', () => {
  test('header: back link, time pill, name with badge, place line, Maps link and the answer line', async ({ page }) => {
    await open(page, 'mid');
    const head = page.locator('.spot header');
    await expect(head.getByRole('link', { name: 'Forecast' })).toBeVisible();
    await expect(head.getByRole('heading', { level: 1, name: /^Madalena/ })).toBeVisible();
    /* The approved mock has no app top bar on this screen; the status is on the other screens. */
    await expect(page.locator('header.top')).toHaveCount(0);
    await expect(page.locator('#status')).toHaveCount(0);
    await expect(head.locator('.badge')).toHaveText('Fair');
    await expect(head).toContainText('Fishability: Fair');
    await expect(head).toContainText('Madalena breakwater · west coast, Faial channel · faces NW');
    const maps = head.getByRole('link', { name: /open in Maps/ });
    await expect(maps).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=38.53622,-28.53302');
    await expect(maps).toHaveAttribute('target', '_blank');
    await expect(maps).toHaveAttribute('rel', /noopener/);
    await expect(head.locator('button.when')).toHaveText(/Tue 24 Nov · 10:00–13:00/);
    await expect(head.locator('.answer')).toHaveText(/^Fishable · /);
    /* Sections in order: the day, the conditions, the fish, then the folds. */
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(screen(page).locator('h2')).toHaveText(['Through the day', 'Conditions', 'Likely fish at 10:00']);
    await expect(screen(page).locator('.more button')).toHaveText(['Why this rating?', 'About this spot', 'Limits used here']);
  });

  test('conditions tiles, why card and the rating line', async ({ page }) => {
    await open(page, 'mid');
    await expect(page.locator('.spot .tile .k')).toHaveText(['Waves here', 'Wind', 'Swell', 'Tide', 'Sea', 'Light']);
    await expect(tile(page, 'Wind')).toContainText('Force 5 from SW');
    await expect(tile(page, 'Light')).toContainText('Daylight');
    await openWhy(page);
    const why = page.locator('.spot .why-card');
    await expect(why.locator('li')).toHaveText(['Waves about 0.9 m here; Fair from 0.7 m.', /^Wind force 5 /]);
    /* The hazard note is shown above the day instead, not again in here. */
    await expect(why).not.toContainText('Fishing limits around the Madalena islets.');
    await expect(why).toContainText('Forecast for Tue 24 Nov, 10:00. The rating describes the forecast, not the rocks on the day.');
  });

  /* Legacy 'sea line says normal'. */
  test('sea line says normal', async ({ page }) => {
    await open(page);
    const a = 19 - sstNormal(2026, 11, 24);
    const want = Math.abs(a) < 1 ? 'about normal for the date' : (a > 0 ? 'warmer than normal' : 'cooler than normal');
    await expect(tile(page, 'Sea')).toContainText(want);
  });

  /* Legacy 'what-if without a sea temperature still rates'. */
  test('what-if without a sea temperature still rates', async ({ page }) => {
    await open(page);
    await pico(page, p => { p.app.manual.sst = null; p.useManual(); });
    await expect(page.locator('.spot header .badge')).not.toHaveText('No forecast');
    await expect(tile(page, 'Sea')).toContainText('temperature unknown');
  });

  /* Legacy 'past the forecast end the spot views show no data'. */
  test('past the forecast end the spot shows no data', async ({ page }) => {
    await open(page);
    await pico(page, p => { p.app.when = Date.UTC(2027, 0, 5, 12); p.app.followNow = false; });
    await expect(page.locator('.spot header .badge')).toHaveText('No forecast');
    await expect(screen(page)).not.toContainText('Fishability:');
    await expect(page.locator('.spot .fish .fishnote')).toHaveText('No forecast for this time, so the fish are ranked by season alone.');
    await expect(page.locator('.spot .tile .k')).toHaveText(['Tide', 'Light']);
    await expect(page.locator('.spot header .answer')).toHaveText('No forecast for this time');
    /* The way to rate it by hand shows without opening the fold. */
    await expect(page.locator('.spot header')).toContainText('The forecast runs to ');
    await page.locator('.spot header').getByRole('button', { name: 'Enter conditions by hand' }).click();
    await expect(page).toHaveURL(/#\/about$/);
    await page.goBack();
    await expect(page.locator('.spot header .answer')).toHaveText('No forecast for this time');
    await openWhy(page);
    await expect(screen(page)).toContainText('No forecast for this time, so this spot is not rated. The forecast runs to ');
    await expect(page.locator('#spot-why').getByRole('button', { name: 'Enter conditions by hand' })).toBeVisible();
    await expect(day(page)).toContainText('No forecast for this date.');
    /* Fish are ranked by season alone, and the breakdown says so. */
    const first = page.locator('.spot .fishrow').first();
    await first.click();
    await expect(page.locator('.spot .breakdown').first()).toHaveText('Without a forecast only how often it is caught from the shore and the season count, for January.');
  });

  /* Legacy 'tapping a fish shows its score breakdown'. */
  test('tapping a fish shows its score breakdown, which stays open when the time changes', async ({ page }) => {
    await open(page);
    const b = fishBtn(page, 'sargo');
    await expect(b).toHaveAttribute('aria-expanded', 'false');
    await b.click();
    await expect(b).toHaveAttribute('aria-expanded', 'true');
    const panel = page.locator('#bd-sargo');
    await expect(panel.locator('.factors li')).toHaveCount(5);
    await expect(panel.locator('.factors li > span:first-child')).toHaveText([
      /^Caught from the shore/, /^Season \(measured\)/, /^Time of day/, /^This spot \(estimated\)/, /^Conditions \(mixed\)/]);
    await daySlider(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.spot h2').nth(2)).toHaveText('Likely fish at 10:30');
    await expect(fishBtn(page, 'sargo')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#bd-sargo .factors li')).toHaveCount(5);
    await fishBtn(page, 'sargo').click();
    await expect(page.locator('#bd-sargo')).toHaveCount(0);
  });

  /* Legacy 'breakdown shows evidence'. */
  test('breakdown shows evidence', async ({ page }) => {
    await open(page);
    await showAll(page);
    await fishBtn(page, 'veja').click();
    const t = await page.locator('#bd-veja').innerText();
    expect(t).toContain('measured');
    expect(t).toContain('estimated');
    expect(t).toContain('multiplied together');
  });

  /* Legacy 'conditions row adds up', with typed values 1.5 °C warmer than normal. */
  test('conditions row adds up', async ({ page }) => {
    await open(page);
    const sst = Math.round((sstNormal(2026, 11, 24) + 1.5) * 10) / 10;
    await page.evaluate(`window.pico.app.manual.sst = ${sst}; window.pico.useManual();`);
    await showAll(page);
    await fishBtn(page, 'veja').click();
    const row = (await page.locator('#bd-veja .factors li').nth(4).locator('.v').innerText()).replace('−', '-');
    const note = (await page.locator('#bd-veja .factors + p').innerText()).replace(/−/g, '-');
    expect(note).toContain('warmer than normal');
    const parts = note.match(/\(([-+]?\d+), estimated\); swell ([-+]?\d+) and tide ([-+]?\d+)/);
    expect(parts, note).not.toBeNull();
    expect(parseInt(row, 10)).toBe(parseInt(parts![1], 10) + parseInt(parts![2], 10) + parseInt(parts![3], 10));
  });

  test('fish rows: photo or drawing, Portuguese name, score, label and bar', async ({ page }) => {
    await open(page, 'mid');
    const rows = page.locator('.spot .fishrow');
    await expect(rows.first()).toContainText('White seabream');
    await expect(rows.first()).toContainText('sargo');
    await expect(rows.first().locator('.score')).toHaveText(/^\d+(Likely|Possible|Unlikely)$/);
    await expect(rows.first().locator('img')).toHaveAttribute('src', /sargo[^/]*\.jpg$/);
    await showAll(page);
    await expect(rows).toHaveCount(SPECIES.length);
    await expect(fishBtn(page, 'moray').locator('svg.pic')).toHaveCount(1);
  });

  /* By default the fish scoring 45 or more (Possible or better), never fewer than the top three; Show all lists every
     fish, keeps focus on the button and lasts until another spot opens. */
  test('the fish list shows the Possible-or-better fish, and Show all lists every fish', async ({ page }) => {
    await open(page, 'mid');
    const w = whenAt(Date.parse(AT10));
    const ranked = rankAt(SPOTS[0], spotCond(SPOTS[0], 0, w, ctxOf('mid')), w);
    const want = fishShown(ranked, {});
    expect(want.length).toBeGreaterThanOrEqual(3);
    expect(want.length).toBeLessThan(SPECIES.length);
    const rows = page.locator('.spot .fishrow');
    await expect(rows).toHaveCount(want.length);
    expect(await rows.evaluateAll(es => es.map(e => e.getAttribute('data-fish')))).toEqual(want.map(x => x.sp.id));
    const b = allFish(page);
    await expect(b).toHaveText('Show all ' + SPECIES.length + ' fish');
    await expect(b).toHaveAttribute('aria-expanded', 'false');
    await expect(b).toHaveAttribute('aria-controls', 'spot-fish');
    await b.focus();
    await page.keyboard.press('Enter');
    await expect(b).toHaveText('Show fewer fish');
    await expect(b).toHaveAttribute('aria-expanded', 'true');
    await expect(b).toBeFocused();
    await expect(rows).toHaveCount(SPECIES.length);
    expect(await rows.evaluateAll(es => es.map(e => e.getAttribute('data-fish')))).toEqual(ranked.map(x => x.sp.id));
    /* A fish below the cut with its breakdown open stays when the list folds back. */
    const low = ranked[ranked.length - 1].sp.id;
    await fishBtn(page, low).click();
    await expect(fishBtn(page, low)).toHaveAttribute('aria-expanded', 'true');
    await b.focus();
    await page.keyboard.press(' ');
    await expect(b).toHaveText('Show all ' + SPECIES.length + ' fish');
    await expect(b).toBeFocused();
    await expect(rows).toHaveCount(want.length + 1);
    await expect(fishBtn(page, low)).toHaveAttribute('aria-expanded', 'true');
    await expect(rows.last()).toHaveAttribute('data-fish', low);
    await fishBtn(page, low).click();
    await expect(rows).toHaveCount(want.length);
    /* The choice resets when another spot opens. */
    await b.click();
    await expect(rows).toHaveCount(SPECIES.length);
    await page.evaluate(() => { location.hash = '#/spot/lajes'; });
    await expect(page.getByRole('heading', { level: 1, name: /^Lajes/ })).toBeVisible();
    await expect(allFish(page)).toHaveText('Show all ' + SPECIES.length + ' fish');
    expect(await rows.count()).toBeLessThan(SPECIES.length);
  });

  /* Without a forecast the fish are ranked by season alone, by the same rule. */
  test('without a forecast the fish list keeps the same rule', async ({ page }) => {
    await open(page);
    await pico(page, p => { p.app.when = Date.UTC(2027, 0, 5, 12); p.app.followNow = false; });
    await expect(page.locator('.spot header .badge')).toHaveText('No forecast');
    const w = whenAt(Date.UTC(2027, 0, 5, 12));
    const ranked = rankAt(SPOTS[0], spotCond(SPOTS[0], 0, w, ctxOf('calm')), w);
    const want = fishShown(ranked, {});
    const rows = page.locator('.spot .fishrow');
    await expect(rows).toHaveCount(want.length);
    expect(await rows.evaluateAll(es => es.map(e => e.getAttribute('data-fish')))).toEqual(want.map(x => x.sp.id));
    await showAll(page);
    await expect(rows).toHaveCount(SPECIES.length);
  });

  test('an Unsafe spot says stay off the rocks, and capped scores say so', async ({ page }) => {
    await open(page, 'rough');
    await expect(page.locator('.spot .fishnote')).toHaveText('Stay off the rocks. Madalena is rated Unsafe at this time, so species scores are capped.');
    await page.locator('.spot .fishrow').first().click();
    await expect(page.locator('.spot .breakdown').first()).toContainText('Capped at 15 because the spot is Unsafe.');
  });

  /* Legacy 'best times renders strip and bars'. */
  test('through the day renders strip and bars', async ({ page }) => {
    await open(page);
    await expect(day(page).locator('.cells .cell')).toHaveCount(48);
    await expect(day(page).locator('.bars .bar')).toHaveCount(48);
    await expect(day(page).locator('.cells .sel')).toHaveCount(1);
    expect(await day(page).locator('.inwin').count()).toBeGreaterThan(0);
    /* The bars show the top fish here at the chosen time (approved mock). */
    await expect(day(page).locator('.windows').first()).toContainText('Good');
    /* Fishability reads first: the strip is 18 px tall with the bars clear above it, and the bars are a soft tint
       outside the chosen window and full strength inside it. */
    const strip = (await day(page).locator('.cells').boundingBox())!;
    expect(strip.height).toBe(18);
    const bars = (await day(page).locator('.bars').boundingBox())!;
    expect(bars.y + bars.height).toBeLessThanOrEqual(strip.y);
    const bg = (sel: string) => day(page).locator(sel).first().evaluate(e => getComputedStyle(e).backgroundColor);
    const inside = await bg('.bar.lk2.inwin, .bar.lk1.inwin, .bar.lk0.inwin');
    const cls = await day(page).locator('.bar.inwin:not(.lx)').first().getAttribute('class');
    const lk = cls!.split(' ').find(c => /^lk\d$/.test(c))!;
    const outside = await bg('.bar.' + lk + ':not(.inwin)');
    expect(outside).not.toBe(inside);
    /* Home's time bar has no bars and keeps its 12 px strip. */
    await page.evaluate(() => { location.hash = '#/'; });
    await page.getByRole('button', { name: 'Other time…' }).click();
    const home = page.getByRole('region', { name: 'When' }).locator('.cells');
    expect((await home.boundingBox())!.height).toBe(12);
    await expect(page.getByRole('region', { name: 'When' }).locator('.bars')).toHaveCount(0);
  });

  test('through the day matches the engine text', async ({ page }) => {
    await open(page, 'mid');
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid'), manual: null, warnings: [], gps: null };
    const w = whenAt(Date.UTC(2026, 10, 24, 11));
    const top = rankAt(SPOTS[0], spotCond(SPOTS[0], 0, w, ctx), w)[0].sp;
    /* No fish picked: the bars show the top fish on the shared score (rel false). */
    const bt = bestTimes(w, SPOTS[0], 0, top.id, ctx, 3, Date.UTC(2026, 10, 24, 11), null, false);
    const parts = bestTimesParts(bt);
    await expect(day(page).locator('.windows:not(.fishwin) li')).toHaveText(bt.stretches.map(s => s.label + ' ' + ['Good', 'Fair', 'Poor', 'Unsafe'][s.level]));
    /* The two lists are labelled: the fishability stretches, then the fish's windows, whose rows give the time, the
       peak score and the worst fishability in it (the engine's parts, with the fish's name moved into the label). */
    await expect(day(page).locator('h3')).toHaveText(['Fishability', 'Best for ' + top.name]);
    await expect(day(page).getByRole('list', { name: 'Fishability' })).toHaveCount(1);
    const f = bt.fish!;
    expect(f.flat).toBeFalsy();
    expect(f.top.length).toBeGreaterThan(0);
    const fishParts = f.top.map(r => [r.label, top.name + ' ' + Math.round(r.peak), ['Good', 'Fair', 'Poor', 'Unsafe'][r.level]]);
    expect(parts.join('|')).toContain(fishParts.flat().join('|'));
    await expect(day(page).getByRole('list', { name: 'Best for ' + top.name }).locator('li'))
      .toHaveText(fishParts.map(([t, sc, lv]) => t + ' score ' + sc.slice(top.name.length + 1) + ' ' + lv + ' at worst'));
    await expect(day(page).locator('.readout')).toHaveText(bt.readout!.time + ' ' + bt.readout!.text);
    await expect(day(page).locator('.keys > *')).toHaveText(bt.keys.map(k => hm(k.m) + ' ' + k.name));
    await expect(day(page).locator('.legend')).toContainText('Now');
    await expect(day(page).locator('.note')).toHaveText(parts[parts.length - 1]);
    await expect(day(page).locator('.legend')).toContainText(top.name + ' score');
    /* Legacy summaries of the strip and the bars, for screen readers. */
    await expect(day(page).locator('.cells')).toHaveAttribute('role', 'img');
    await expect(day(page).locator('.cells')).toHaveAttribute('aria-label', bt.stripLabel);
    await expect(day(page).locator('.bars')).toHaveAttribute('role', 'img');
    await expect(day(page).locator('.bars')).toHaveAttribute('aria-label', bt.barsLabel);
    await expect(day(page).locator('.now')).toHaveCount(1);
    await expect(day(page).locator('svg polyline')).toHaveCount(1);
    expect(spotCond(SPOTS[0], 0, w, ctx).rating).not.toBeNull();
  });

  /* Typed values on 15 July 2027 at 21:00 UTC (21:00 in the Azores, UTC+0 in summer): there sargo is out of season, so
     the top fish at Calheta is one seldom caught from the shore (jackmackerel as the data stand), whose shared and own
     scores differ. The row, readout and bars all show the shared score. */
  test('the top fish shares its row\'s score in the readout and the bars', async ({ page }) => {
    const M = { sst: 19, waveH: 1.8, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 }, U = Date.UTC(2027, 6, 15, 21);
    const i = SPOTS.findIndex(x => x.id === 'calheta'), spot = SPOTS[i], w = whenAt(U);
    const ctx: CondCtx = { source: 'manual', live: null, manual: M, warnings: [], gps: null };
    const top = rankAt(spot, spotCond(spot, i, w, ctx), w)[0], r = top.r as Score;
    /* The case only discriminates if the top fish's shore catch rate is below 1 and the two scores differ. */
    expect(top.sp.base).toBeLessThan(1);
    expect(r.rel).not.toBe(r.score);
    const shared = bestTimes(w, spot, i, top.sp.id, ctx, 3, U, null, false);
    await open(page, 'calm', AT10, '#/spot/calheta');
    await page.evaluate(([m, u]) => {
      const p = (window as unknown as { pico: Pico }).pico;
      p.app.manual = m as Record<string, unknown>; p.useManual(); p.app.followNow = false; p.app.when = u;
    }, [M, U] as const);
    const row = page.locator('.spot .fishrow').first();
    await expect(row).toHaveAttribute('data-fish', top.sp.id);
    await expect(row.locator('.score')).toContainText(String(r.score));
    await expect(day(page).locator('.readout')).toContainText(top.sp.name + ' ' + r.score);
    await expect(day(page).locator('.bars')).toHaveAttribute('aria-label', shared.barsLabel);
  });

  /* Legacy 'best times note names the picked fish'. The bars show the top fish here, and the note names it. */
  test('through the day note names the fish the bars show', async ({ page }) => {
    await open(page);
    const top = await page.locator('.spot .fishrow .sname').first().evaluate(e => e.firstChild?.textContent?.trim() ?? '');
    await expect(day(page).locator('.note')).toContainText('The bars show the ' + top + ' score.');
    await expect(day(page).locator('.note')).not.toContainText('Pick another fish');
    await expect(day(page)).not.toContainText('Pick a fish above');
    await expect(day(page).locator('.legend')).toContainText(top + ' score');
  });

  /* Legacy 'the best-times timeline moves the time with the arrow keys'. */
  test('the day timeline moves the shared time with the arrow keys', async ({ page }) => {
    await open(page);
    const s = daySlider(page);
    await s.focus();
    await page.keyboard.press('ArrowRight');
    await expect(day(page).locator('.readout b')).toHaveText('10:30–11:00');
    await expect(s).toHaveAttribute('aria-valuetext', /^10:30–11:00: (Good|Fair|Poor|Unsafe), [A-Za-z /]+ \d+$/);
    await expect(page.locator('.spot header button.when')).toHaveText(/10:30–13:30/);
    await page.keyboard.press('Home');
    await expect(day(page).locator('.readout b')).toHaveText('00:00–00:30');
    await expect(s).toBeFocused();
  });

  test('the time pill opens the time presets for this spot, Other time… the full bar, and they change the screen live', async ({ page }) => {
    await open(page, 'mid');
    const pill = page.locator('.spot header button.when');
    await expect(pill).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('region', { name: 'When' })).toHaveCount(0);
    await pill.click();
    await expect(pill).toHaveAttribute('aria-expanded', 'true');
    const sheet = page.locator('#spot-time');
    await expect(sheet.getByRole('button', { name: 'Tomorrow' })).toBeVisible();
    const bar = page.getByRole('region', { name: 'When' });
    await expect(bar).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Other time…' }).click();
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('slider')).toHaveAttribute('aria-valuetext', /at Madalena$/);
    await sheet.getByRole('button', { name: 'Dusk' }).click();
    await expect(page.locator('#announce')).toHaveText(await bar.getByRole('slider').getAttribute('aria-valuetext') ?? 'x');
    await expect(page.locator('#announce')).toHaveText(/^Tue 24 Nov \d\d:\d\d, /);
    const t = norm(await pill.innerText());
    expect(t).not.toContain('10:00–13:00');
    await expect(page.locator('.spot h2').nth(2)).toHaveText('Likely fish at ' + t.slice(t.indexOf('· ') + 2, t.indexOf('· ') + 7));
    /* Escape closes the full bar first (focus back on Other time…), then the sheet (focus back on the pill). */
    await bar.getByRole('slider').focus();
    await page.keyboard.press('Escape');
    await expect(bar).toHaveCount(0);
    await expect(sheet.getByRole('button', { name: 'Other time…' })).toBeFocused();
    await expect(pill).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(pill).toHaveAttribute('aria-expanded', 'false');
    await expect(pill).toBeFocused();
  });

  test('back button pops to home with the time unchanged', async ({ page }) => {
    await mockNetwork(page, 'mid');
    await freeze(page, AT10);
    await page.goto('./');
    await expect(page.locator('#status')).toContainText('Forecast');
    await page.getByRole('button', { name: 'Other time…' }).click();
    const hs = page.getByRole('region', { name: 'When' }).getByRole('slider');
    await hs.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const readout = norm(await page.locator('.presets .readout').innerText());
    /* A listed spot (the top one is the headline, not a card). */
    const id = await page.locator('.cards .card').first().getAttribute('data-spot');
    const card = page.locator(`.cards .card[data-spot="${id}"]`);
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#/spot/${id}$`));
    await expect(page.locator('.spot header button.when')).toHaveText(new RegExp(readout.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await page.goBack();
    await expect(page).not.toHaveURL(/spot/);
    await expect(page.locator('.presets .readout')).toHaveText(readout);
    await expect(card).toBeFocused();

    /* The back link does the same, without adding a history entry. */
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#/spot/${id}$`));
    const before = await page.evaluate(() => history.length);
    await page.locator('.spot a.back').click();
    await expect(page).not.toHaveURL(/spot/);
    await expect(card).toBeFocused();
    expect(await page.evaluate(() => history.length)).toBe(before);
    await expect(page.locator('.presets .readout')).toHaveText(readout);
  });

  /* Opened directly (a shared link), there is no Home entry behind the spot, so the back link adds one (go('/')) rather
     than leaving the app: browser Back from Home then returns to the spot. */
  test('the back link from a spot opened directly goes home with focus on its card', async ({ page }) => {
    await open(page, 'mid', AT10, '#/spot/lajes');
    await page.locator('.spot a.back').click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.cards .card[data-spot="lajes"]')).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/#\/spot\/lajes$/);
  });

  /* Opened from the week or a fish's page, the back link says Back and returns there, without a new history entry. */
  test('from the week, the back link says Back and steps back to the week', async ({ page }) => {
    await open(page, 'calm', AT10, '#/week');
    await expect(page.locator('.week button.wk').first()).toBeVisible();
    await page.locator('.week button.wk[data-week="2026-11-25|lajes"]').click();
    await expect(page).toHaveURL(/#\/spot\/lajes$/);
    const back = page.locator('.spot a.back');
    await expect(back).toHaveText('Back');
    await expect(back).toHaveAttribute('href', '#/week');
    const before = await page.evaluate(() => history.length);
    await back.click();
    await expect(page).toHaveURL(/#\/week$/);
    await expect(page.getByRole('heading', { level: 2, name: 'This week' })).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(before);
  });

  test('from a fish page, the back link says Back and steps back to the fish', async ({ page }) => {
    await open(page, 'mid', AT10, '#/fish/sargo');
    const row = page.locator('.fishdetail .bestnow a');
    await row.click();
    await expect(page).toHaveURL(/#\/spot\//);
    await expect(page.locator('.spot a.back')).toHaveText('Back');
    await page.locator('.spot a.back').click();
    await expect(page).toHaveURL(/#\/fish\/sargo$/);
    await expect(page.getByRole('heading', { level: 2, name: SPECIES.find(s => s.id === 'sargo')!.name })).toBeVisible();
  });

  /* The tab bar from a spot: each tab opens its screen, the spot's unknown-id redirect does not fire on the way out, and
     Back returns to the spot. */
  test('from a spot, the Fish tab and the Week address open their screens with a sane history', async ({ page }) => {
    await open(page, 'mid', AT10);
    const h0 = await page.evaluate(() => history.length);
    await page.getByRole('tab', { name: 'Fish' }).click();
    await expect(page).toHaveURL(/#\/fish$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Fish' })).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(h0 + 1);
    await page.goBack();
    await expect(page).toHaveURL(/#\/spot\/madalena$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Madalena/ })).toBeVisible();
    await page.evaluate(() => { location.hash = '#/week'; });
    await expect(page).toHaveURL(/#\/week$/);
    await expect(page.getByRole('heading', { level: 2, name: 'This week' })).toBeVisible();
    /* Still there a moment later: no redirect went home. */
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/#\/week$/);
    expect(await page.evaluate(() => history.length)).toBe(h0 + 1);
    await page.goBack();
    await expect(page).toHaveURL(/#\/spot\/madalena$/);
  });

  /* The redirect replaces the bad entry, so Back does not return to it (and bounce home again). */
  test('an unknown spot id goes home without trapping Back', async ({ page }) => {
    await page.goto('about:blank');
    const before = await page.evaluate(() => history.length);
    await open(page, 'mid', AT10, '#/spot/nowhere');
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.cards .card')).toHaveCount(SPOTS.length - 1);
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await page.goBack();
    await expect(page).toHaveURL('about:blank');
  });

  test('the answer line and badge match the Home card that opened the spot', async ({ page }) => {
    await mockNetwork(page, 'mid');
    await freeze(page, AT10);
    await page.goto('./');
    await expect(page.locator('#status')).toContainText('Forecast');
    const card = page.locator('a.headline.go[data-spot]');
    const want = norm(await card.locator('.badge').first().innerText());
    const id = await card.getAttribute('data-spot');
    await card.click();
    await expect(page).toHaveURL(new RegExp(`#/spot/${id}$`));
    await expect(page.locator('.spot header .badge')).toHaveText(want);
    await expect(page.locator('.spot header .answer')).toHaveText(/^Fishable · /);
  });

  test('an Unsafe spot says when it is fishable today, or Unsafe for the rest of the day, and why', async ({ page }) => {
    await open(page, 'rough');
    await expect(page.locator('.spot header .badge')).toHaveText('Unsafe');
    const ctx: CondCtx = { source: 'live', live: fixtureFor('rough'), manual: null, warnings: [], gps: null };
    const why = spotWindow(SPOTS[0], 0, Date.parse(AT10), 3, '', ctx, null).worstWhy;
    expect(why).toBeTruthy();
    await expect(page.locator('.spot header .answer')).toHaveText(new RegExp('^Unsafe( for the rest of the day| · fishable from \\d\\d:\\d\\d) · '));
    await expect(page.locator('.spot header .answer .why')).toHaveText(' · ' + why);
  });

  test('the spot hazard note shows without opening anything, and only once', async ({ page }) => {
    await open(page, 'mid');
    const hazard = SPOTS[0].hazard!;
    await expect(page.locator('.spot .body > .hazard')).toHaveText(hazard);
    await expect(page.locator('.spot .body > .hazard')).toBeVisible();
    await openWhy(page);
    await expect(page.locator('#spot-why .why-card')).toBeVisible();
    await expect(page.locator('.spot').getByText(hazard)).toHaveCount(1);
  });

  test('Why this rating? is collapsed by default', async ({ page }) => {
    await open(page, 'mid');
    const why = page.getByRole('button', { name: 'Why this rating?' });
    await expect(why).toHaveAttribute('aria-expanded', 'false');
    await expect(why).toHaveAttribute('aria-controls', 'spot-why');
    await expect(page.locator('.spot .why-card')).toHaveCount(0);
    await why.click();
    await expect(why).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#spot-why .why-card h2')).toHaveText('Why Fair at 10:00');
    await why.click();
    await expect(page.locator('.spot .why-card')).toHaveCount(0);
  });

  test('about this spot and limits are collapsed disclosures', async ({ page }) => {
    await open(page, 'mid');
    const about = page.getByRole('button', { name: 'About this spot' });
    const lim = page.getByRole('button', { name: 'Limits used here' });
    await expect(about).toHaveAttribute('aria-expanded', 'false');
    await expect(screen(page)).not.toContainText('Harbour breakwater facing the Faial channel.');
    await about.click();
    await expect(about).toHaveAttribute('aria-expanded', 'true');
    await expect(screen(page)).toContainText('Harbour breakwater facing the Faial channel.');
    await expect(screen(page)).toContainText('Shallow rocky shelf: 20 m about 735 m out');
    await lim.click();
    await expect(lim).toHaveAttribute('aria-expanded', 'true');
    await expect(screen(page)).toContainText('Unsafe: waves 2 m, wind force 7, gusts force 8.');
    await expect(screen(page)).toContainText('These are cautious starting numbers, to be tuned as days out show what is really too rough.');
  });

  test('no horizontal scroll at 360 px, and 44 px targets', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, 'mid');
    await fishBtn(page, 'sargo').click();
    await page.getByRole('button', { name: 'Limits used here' }).click();
    await openWhy(page);
    await page.locator('.spot header button.when').click();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    const targets = page.locator('.spot a.back, .spot header button.when, .spot .fishrow, .spot .fish button.allfish, .spot .more button');
    const n = await targets.count();
    for (let k = 0; k < n; k++) {
      const box = await targets.nth(k).boundingBox();
      expect(box!.height, await targets.nth(k).innerText()).toBeGreaterThanOrEqual(44);
    }
    /* At 320 px too, with every fish listed. */
    await page.setViewportSize({ width: 320, height: 780 });
    await showAll(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('the screen slides in, except with reduced motion', async ({ page }) => {
    await open(page, 'mid');
    expect(await screen(page).evaluate(e => getComputedStyle(e).animationDuration)).toBe('0.2s');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./?test#/');
    await page.goto('./?test#/spot/madalena');
    await expect(screen(page)).toBeVisible();
    expect(await screen(page).evaluate(e => getComputedStyle(e).animationName)).toBe('none');
  });
});
