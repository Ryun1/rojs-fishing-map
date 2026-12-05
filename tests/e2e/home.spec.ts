import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SPOTS } from '../../src/engine/data';
import { LEVELS, spotCond, type CondCtx, type Live } from '../../src/engine/conditions';
import { rankSpots, summary } from '../../src/engine/forecast';
import { moonInfo } from '../../src/engine/sky';
import { summaryParts } from '../../src/engine/text';
import { whenAt } from '../../src/engine/time';
import { bestText, cardLine, compactCard, headline, partial, worstText } from '../../src/ui/home';
import { WARN } from '../engine/fixtures';
import { fixtureFor, freeze, mockNetwork, savedForecast, type NetKind } from './fixtures';

type G = Record<string, { summary: Record<string, string>; rankSpots: Record<string, { spot: string; level: number | null }[]> }>;
const GF = JSON.parse(readFileSync('tests/golden/forecast.json', 'utf8')) as G;

/* 10:00 UTC on 24 Nov is 09:00 in the Azores. */
const NOV = '2026-11-24T10:00:00Z';
const T10 = Date.UTC(2026, 10, 24, 10);
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

const verdict = (page: Page) => page.locator('.verdict');
const head = (page: Page) => page.locator('.headline');
const cards = (page: Page) => page.locator('.cards .card');
const markers = (page: Page) => page.locator('.map .mk');
const slider = (page: Page) => page.getByRole('region', { name: 'When' }).getByRole('slider');
/* The full time bar (day strip, scrubber, window popover) opens under the presets with "Other time…". */
const otherTime = (page: Page) => page.getByRole('button', { name: 'Other time…' }).click();
const textOf = async (page: Page, sel: string): Promise<string> => norm(await page.locator(sel).evaluate(e => e.textContent ?? ''));

async function open(page: Page, kind: NetKind = 'mid', iso = NOV, path = './'): Promise<void> {
  await mockNetwork(page, kind);
  await freeze(page, iso);
  await page.goto(path);
  if (kind !== 'offline') await expect(page.locator('#status')).toContainText('Forecast');
}

/* What the engine's text builder says for the home verdict (the chosen spot is the default, Madalena). */
function expected(utc: number, live: Live | null, o: { followNow: boolean; loading?: boolean }): string {
  const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };
  const when = whenAt(utc), conds = SPOTS.map((s, i) => spotCond(s, i, when, ctx));
  const sm = summary(when, conds, ctx, { followNow: o.followNow, fish: '', spot: 0 });
  return norm(summaryParts(sm, when, { followNow: o.followNow, manual: false, loading: !!o.loading, live: !!live }).join(''));
}

test.describe('home', () => {
  test('the headline names the top-ranked spot with its level and best time', async ({ page }) => {
    await open(page);
    const live = fixtureFor('mid');
    const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };
    const ranked = rankSpots(T10, 3, '', ctx);
    await expect(head(page).getByRole('heading', { level: 3 })).toHaveText(ranked[0].spot.name + LEVELS[ranked[0].level!]);
    await expect(head(page).locator('.eyebrow')).toHaveText('Go to');
    await expect(cards(page)).toHaveCount(SPOTS.length - 1);
    await expect(cards(page).locator('.nm')).toHaveText(ranked.slice(1).map(r => r.spot.name));
    await expect(cards(page).locator('.rk')).toHaveText(ranked.slice(1).map((_, k) => String(k + 2)));

    /* Four half hours on: 11:00 local, 12:00 UTC, the golden ranking for that case. */
    await otherTime(page);
    await slider(page).focus();
    for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowRight');
    await expect(slider(page)).toHaveAttribute('aria-valuetext', /^Tue 24 Nov 11:00/);
    const g = GF.mid.rankSpots['2026-11-24T12:00Z|3|'];
    const name = (id: string) => SPOTS.find(s => s.id === id)!.name;
    const h3 = head(page).getByRole('heading', { level: 3 });
    await expect(h3).toHaveText(name(g[0].spot) + LEVELS[g[0].level!]);
    await expect(h3.locator('.badge')).toHaveText(LEVELS[g[0].level!]);
    /* Two lines: the best time first, then the fish. */
    const lines = head(page).locator('.lines p');
    await expect(lines).toHaveCount(2);
    await expect(lines.nth(0)).toHaveClass(/\bbest\b/);
    await expect(lines.nth(0)).toHaveText(/^((Tomorrow|Mon|Tue|Wed|Thu|Fri|Sat|Sun) )?(best|Good|Fair|Poor) (\d\d:\d\d–\d\d:\d\d|until sunset)$/);
    const h = headline(rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', ctx), whenAt(Date.UTC(2026, 10, 24, 12)), 3, ctx, null);
    expect(h.kind).toBe('go');
    if (h.kind !== 'go') return;
    await expect(lines).toHaveText([bestText(h.r.level!, h.best!, Date.parse(NOV)), 'Top fish: ' + h.fish.join(', ')]);
    /* The list under "Other spots" starts at the golden ranking's second spot, numbered 2. */
    const list = page.getByRole('region', { name: 'Other spots' });
    await expect(list.locator('.cards .card .nm')).toHaveText(g.slice(1).map(r => name(r.spot)));
    await expect(list.locator('.cards .card .badge')).toHaveText(g.slice(1).map(r => (r.level === null ? 'No forecast' : LEVELS[r.level])));
    await expect(list.locator('.cards .card .rk').first()).toHaveText('2');
    /* The first listed card (the golden ranking's second spot) still has its fish line, worst moment and photo. */
    await expect(cards(page).first()).toContainText('White seabream 88 at 11:00');
    await expect(cards(page).first()).toContainText('At worst: Waves about 1.0 m here; Fair from 0.7 m.');
    await expect(cards(page).first().locator('img')).toHaveAttribute('src', /sargo[^/]*\.jpg$/);
    /* The engine summary (the old verdict) is not shown when there is a forecast. */
    await expect(verdict(page)).toHaveCount(0);
  });

  test('the best time is in the body colour at weight 600, the fish under it muted', async ({ page }) => {
    await open(page);
    const st = await head(page).evaluate(e => {
      const c = (s: string) => getComputedStyle(e.querySelector(s)!);
      return { best: c('.best').color, weight: c('.best').fontWeight, fish: c('.fish').color, fg: c('h3').color };
    });
    expect(st.weight).toBe('600');
    expect(st.best).toBe(st.fg);
    expect(st.fish).not.toBe(st.fg);
  });

  /* 22:00 with a forecast that ends at 02:00: no daylight left today and none rated tomorrow, so no best time. */
  test('with no best time the go card shows only the fish line', async ({ page }) => {
    const now = Date.UTC(2026, 10, 24, 23), until = Date.UTC(2026, 10, 25, 2);
    await mockNetwork(page, 'mid', [], { until });
    await freeze(page, new Date(now).toISOString());
    await page.goto('./');
    await expect(page.locator('#status')).toContainText('Forecast');
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid', until), manual: null, warnings: [], gps: null };
    const h = headline(rankSpots(now, 3, '', ctx), whenAt(now), 3, ctx, null);
    expect(h.kind).toBe('go');
    if (h.kind !== 'go') return;
    expect(h.best).toBeNull();
    await expect(head(page).locator('.lines p')).toHaveText(['Top fish: ' + h.fish.join(', ')]);
    await expect(head(page).locator('.best')).toHaveCount(0);
  });

  test('tapping the headline opens its spot, and Back returns focus to it', async ({ page }) => {
    await open(page);
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid'), manual: null, warnings: [], gps: null };
    const id = rankSpots(T10, 3, '', ctx)[0].spot.id;
    await page.locator('a.headline.go').click();
    await expect(page).toHaveURL(new RegExp(`#/spot/${id}$`));
    await page.goBack();
    await expect(page).toHaveURL(/#\/$|:4173\/$/);
    await expect(page.locator('a.headline.go')).toBeFocused();
  });

  /* A yellow sea warning until Thursday: every spot is Poor or worse today, Fair again on Thursday morning. */
  test('the better line opens that spot at that day and part', async ({ page }) => {
    await mockNetwork(page, 'mid', WARN);
    await freeze(page, NOV);
    await page.goto('./?test');
    const better = page.getByRole('button', { name: /^Better:/ });
    await expect(better).toHaveText('Better: Thu morning at São Roque');
    await expect(head(page).getByRole('heading', { level: 3 })).toContainText('Poor');
    await better.click();
    await expect(page).toHaveURL(/#\/spot\/saoroque$/);
    const st = await page.evaluate(`(() => { const a = window.pico.app; return { spot: a.spot, len: a.len, follow: a.followNow, when: a.when }; })()`) as { spot: string; len: number; follow: boolean; when: number };
    expect(st).toEqual({ spot: 'saoroque', len: 6, follow: false, when: Date.parse('2026-11-26T07:00:00Z') });
    await expect(page.locator('.spot header button.when')).toContainText('Thu 26 Nov · 06:00–12:00');
    /* Back on Home the window is Thursday morning, so there is no better line to return to: the headline gets focus. */
    await page.goBack();
    await expect(page.locator('.better button')).toHaveCount(0);
    await expect(page.locator('a.headline.go')).toBeFocused();
  });

  test('the back link from the headline spot, opened directly, returns focus to the headline', async ({ page }) => {
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid'), manual: null, warnings: [], gps: null };
    const id = rankSpots(T10, 3, '', ctx)[0].spot.id;
    await mockNetwork(page, 'mid');
    await freeze(page, NOV);
    await page.goto('./#/spot/' + id);
    await expect(page.locator('.spot .badge').first()).not.toHaveText('No forecast');
    await page.locator('.spot a.back').click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator(`a.headline.go[data-spot="${id}"]`)).toBeFocused();
  });

  test('all spots unsafe: stay off the rocks, no go-to line', async ({ page }) => {
    await open(page, 'rough');
    const card = page.locator('.headline.bad');
    await expect(card.locator('.eyebrow')).toHaveText('Every spot turns Unsafe in this window');
    await expect(card.getByRole('heading', { level: 3 })).toHaveText('Stay off the rocks');
    await expect(card).toContainText('Wind force 7; Unsafe from force 7.');
    await expect(page.getByText('Go to')).toHaveCount(0);
    await expect(page.getByText('Look at the Week tab')).toHaveCount(0);
    await expect(page.locator('.better')).toContainText('Nothing better later this week');
    await expect(page.locator('.better').getByRole('link', { name: 'See the week' })).toBeVisible();
    /* The headline names no spot to go to, so the list is every spot from 1, headed "Spots". */
    await expect(page.locator('.ranked h3')).toHaveText('Spots');
    await expect(cards(page)).toHaveCount(SPOTS.length);
    await expect(cards(page).locator('.rk').first()).toHaveText('1');
    /* Every card is compact: the Unsafe badge says it, so no fish line, picture or "No species score" line. */
    await expect(cards(page).locator('.line, img, svg.pic')).toHaveCount(0);
    await expect(page.getByText('No species score')).toHaveCount(0);
    await expect(cards(page).locator('.why').first()).toHaveText(/^At worst: .+/);
  });

  /* Poor and Unsafe cards are compact (rank, name, badge, reason); Good, Fair and unrated ones keep the fish line and
     picture; the partial-forecast note shows on any card it applies to. The forecast here ends an hour before the
     window does. */
  test('card contents follow the level, with the partial-forecast note where it applies', async ({ page }) => {
    const until = T10 + 2 * 3600000;
    await mockNetwork(page, 'mid', [], { until });
    await freeze(page, NOV);
    await page.goto('./');
    await expect(page.locator('#status')).toContainText('Forecast');
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid', until), manual: null, warnings: [], gps: null };
    const listed = rankSpots(T10, 3, '', ctx).slice(1);
    expect(listed.some(compactCard)).toBe(true);
    expect(listed.some(r => !compactCard(r))).toBe(true);
    expect(listed.some(partial)).toBe(true);
    await expect(cards(page)).toHaveCount(listed.length);
    for (const [k, r] of listed.entries()) {
      const card = cards(page).nth(k);
      await expect(card).toHaveAttribute('data-spot', r.spot.id);
      const whys = [worstText(r), partial(r) ? 'The forecast covers only part of this window.' : null].filter((x): x is string => !!x);
      await expect(card.locator('.why')).toHaveText(whys);
      if (compactCard(r)) {
        await expect(card.locator('.line, img, svg.pic')).toHaveCount(0);
      } else {
        await expect(card.locator('.line')).toHaveText(cardLine(r));
        await expect(card.locator('.line img')).toHaveAttribute('width', '40');
      }
      /* One link, read in order: rank, name, level, then the rest. */
      const text = norm(await card.innerText());
      expect(text.startsWith(norm(`${k + 2} ${r.spot.name} ${r.level === null ? 'No forecast' : LEVELS[r.level]}`))).toBe(true);
    }
  });

  test('the mid forecast at 390 px: compact Poor cards keep Home short, and the fish line is one line', async ({ page }) => {
    await open(page);
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid'), manual: null, warnings: [], gps: null };
    const listed = rankSpots(T10, 3, '', ctx).slice(1);
    expect(listed.filter(compactCard).length).toBe(7);
    await expect(cards(page).locator('.line')).toHaveCount(listed.length - 7);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1950);
    for (const l of await cards(page).locator('.line').all()) expect((await l.boundingBox())!.height).toBeLessThan(26);
  });

  test('See the week opens the week, and its back link returns to Home', async ({ page }) => {
    await open(page);
    await page.getByRole('link', { name: 'See the week' }).click();
    await expect(page).toHaveURL(/#\/week$/);
    const len = await page.evaluate(() => history.length);
    await page.locator('.week a.back').click();
    await expect(page).toHaveURL(/#\/$|:4173\/$/);
    await expect(head(page)).toBeVisible();
    /* history.back(), not a new entry. */
    expect(await page.evaluate(() => history.length)).toBe(len);
  });

  test('typed values hide the better line but keep See the week', async ({ page }) => {
    await open(page);
    await expect(page.locator('.better')).toBeVisible();
    await page.goto('./#/about');
    await page.getByRole('button', { name: 'Rate the spots with these values' }).click();
    await expect(page.locator('.manual')).toBeVisible();
    await expect(head(page)).toBeVisible();
    await expect(page.locator('.better button, .better span')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'See the week' })).toBeVisible();
  });

  test('the map has a marker per spot, its level matching the card badge', async ({ page }) => {
    await open(page);
    await expect(markers(page)).toHaveCount(SPOTS.length);
    const n = await cards(page).count();
    for (let k = 0; k < n; k++) {
      const card = cards(page).nth(k);
      const id = await card.getAttribute('data-spot');
      const badge = norm(await card.locator('.badge').innerText());
      const mk = page.locator(`.map .mk[data-spot="${id}"]`);
      const level = badge === 'No forecast' ? 'x' : String(LEVELS.indexOf(badge));
      await expect(mk).toHaveAttribute('data-level', level);
      await expect(mk.locator('.shape.on')).toHaveClass(new RegExp('\\bs' + level + '\\b'));
      await expect(mk).toHaveAttribute('aria-label', SPOTS.find(s => s.id === id)!.name + ', ' + badge);
    }
    await expect(page.getByRole('button', { name: 'Madalena, Fair' })).toHaveCount(1);
    await expect(page.locator('.legend')).toContainText('© OpenStreetMap contributors');
    await expect(page.locator('.map .dial')).toHaveText(['Wind F5', 'Sea 1.0 m']);
  });

  /* Legacy 'map markers do not overlap', on both colour schemes: each marker's ring (drawn at 80%) clears every other,
     and a marker moved by label.at has a lead line back to its real position. */
  for (const scheme of ['light', 'dark'] as const) {
    test(`map markers do not overlap (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);
      const mk = await page.locator('.map .mk .ring').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; }));
      expect(mk.length).toBe(SPOTS.length);
      mk.forEach((a, i) => mk.forEach((b, j) => {
        if (j <= i) return;
        const dx = (a.l + a.r - b.l - b.r) / 2, dy = (a.t + a.b - b.t - b.b) / 2;
        expect(Math.sqrt(dx * dx + dy * dy), SPOTS[i].id + ' overlaps ' + SPOTS[j].id).toBeGreaterThanOrEqual((a.w + b.w) / 2);
      }));
      await expect(page.locator('.map .lead')).toHaveCount(SPOTS.filter(s => s.label.at && (s.label.at[0] || s.label.at[1])).length);
      await expect(page.locator('.map .mk .lbl')).toHaveText(SPOTS.map(s => s.short || s.name));
    });
  }

  test('map markers are one tab stop with arrow keys, and open the spot', async ({ page }) => {
    await open(page);
    await expect(page.locator('.map .mk[tabindex="0"]')).toHaveCount(1);
    await page.locator('.map .mk[data-spot="madalena"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.map .mk[data-spot="saoroque"]')).toBeFocused();
    await page.keyboard.press('End');
    await expect(page.locator(`.map .mk[data-spot="${SPOTS[SPOTS.length - 1].id}"]`)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#/spot/${SPOTS[SPOTS.length - 1].id}$`));
  });

  test('no forecast keeps the old none wording and buttons', async ({ page }) => {
    await open(page, 'offline');
    await expect(page.locator('#status')).toContainText('No forecast');
    await expect(head(page)).toHaveCount(0);
    await expect(page.locator('.better button, .better span')).toHaveCount(0);
    /* The week stays one tap away (it says itself that there is no forecast). */
    await expect(page.getByRole('link', { name: 'See the week' })).toBeVisible();
    await expect(page.locator('.ranked h3')).toHaveText('Spots');
    await expect(cards(page)).toHaveCount(SPOTS.length);
    await expect(cards(page).locator('.badge')).toHaveText(Array(SPOTS.length).fill('No forecast'));
    for (const m of await markers(page).all()) await expect(m).toHaveAttribute('aria-label', /, no forecast$/);
    await expect(verdict(page).locator('h3')).toHaveText('No forecast for this time');
    await expect.poll(() => textOf(page, '.verdict .sum')).toBe(expected(T10, null, { followNow: true }));
    await expect(verdict(page)).toContainText('The forecast could not be loaded. Tide, light and the fish in season are still shown for each spot.');
    await expect(verdict(page).getByRole('button', { name: 'Try the forecast again' })).toBeVisible();
    await expect(verdict(page).getByRole('button', { name: 'Enter conditions by hand' })).toBeVisible();
    await expect(page.locator('.ranked .msg')).toHaveText('No forecast loaded. Refresh the forecast, or enter conditions by hand under About.');
    await otherTime(page);
    await expect(page.locator('.strip-at')).toHaveText('no forecast');
  });

  test('while the first forecast loads, the verdict says it is loading', async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>(r => { release = r; });
    await mockNetwork(page, 'mid', [], { gate });
    await freeze(page, NOV);
    await page.goto('./');
    await expect(verdict(page).locator('h3')).toHaveText('Loading the forecast…');
    await expect.poll(() => textOf(page, '.verdict .sum')).toBe(expected(T10, null, { followNow: true, loading: true }));
    await expect(verdict(page).getByRole('button')).toHaveCount(0);
    /* No "No forecast loaded" under a verdict that says it is loading. */
    await expect(page.locator('.ranked .msg')).toHaveCount(0);
    await expect(cards(page)).toHaveCount(SPOTS.length);
    release();
    /* Once it loads, the headline answers and the verdict goes. */
    await expect(head(page).getByRole('heading', { level: 3 })).toBeVisible();
    await expect(verdict(page)).toHaveCount(0);
  });

  test('typed values show the "Using your own conditions" banner', async ({ page }) => {
    await open(page, 'offline', NOV, './#/about');
    await page.getByRole('button', { name: 'Rate the spots with these values' }).click();
    await expect(page.locator('.manual')).toContainText('Using your own conditions. Every spot is rated from the values you entered by hand.');
    await expect(page.locator('.manual').getByRole('button', { name: 'Load the forecast' })).toBeVisible();
    for (const b of await cards(page).locator('.badge').all()) await expect(b).not.toHaveText('No forecast');
    await expect(head(page).locator('.eyebrow')).toHaveText(/^(Go to|Every spot turns Unsafe in this window)$/);
  });

  /* Legacy #sunline's moon phase, under the full time bar (Other time…); one line at 360 px for every phase of a month. */
  test('the moon phase shows under the time bar, on one line at 360 px through a whole month', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await mockNetwork(page, 'offline');
    await freeze(page, NOV);
    await page.goto('./?test');
    await otherTime(page);
    const moon = page.locator('.timebar .moon');
    await expect(moon).toHaveText(moonInfo(2026, 11, 24));
    for (let k = 0; k < 30; k++) {
      const utc = Date.UTC(2026, 11, 1 + k, 12);
      await page.evaluate(u => { const a = (window as unknown as { pico: { app: { when: number; followNow: boolean } } }).pico.app; a.when = u; a.followNow = false; }, utc);
      const d = new Date(utc);
      await expect(moon).toHaveText(moonInfo(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()));
      const fit = await moon.evaluate(e => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().height < 20);
      expect(fit, await moon.innerText()).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('a yellow sea warning shows the IPMA banner', async ({ page }) => {
    await mockNetwork(page, 'mid', WARN);
    await freeze(page, NOV);
    await page.goto('./');
    await expect(page.locator('.warnbanner')).toHaveText('IPMA warning in force: sea state (yellow) until Wed 25 Nov, 23:00.');
    await expect(page.locator('.warnnote')).toHaveCount(0);
  });

  /* The warnings are app-wide: once each, on the week (under the top bar) and on a spot (top of its content). */
  test('the IPMA banner and warnings note show on the week and on a spot, once each', async ({ page }) => {
    await mockNetwork(page, 'mid', WARN);
    await freeze(page, NOV);
    await page.goto('./#/week');
    await expect(page.locator('.warnbanner')).toHaveCount(1);
    await expect(page.locator('.warnbanner')).toHaveText('IPMA warning in force: sea state (yellow) until Wed 25 Nov, 23:00.');
    await page.goto('./#/spot/madalena');
    await expect(page.locator('.warnbanner')).toHaveCount(1);
    await expect(page.locator('.spot .body .warnbanner')).toBeVisible();
    await page.goto('./#/');
    await expect(page.locator('.warnbanner')).toHaveCount(1);
  });

  test('the warnings note shows on the week and on a spot when the warnings are missing', async ({ page }) => {
    await savedForecast(page, 'mid', Date.UTC(2026, 10, 24, 9));
    await open(page, 'offline', NOV, './#/week');
    await expect(page.locator('.warnnote')).toHaveCount(1);
    await expect(page.locator('.warnnote')).toHaveText('Official warnings not checked.');
    await page.goto('./#/spot/lajes');
    await expect(page.locator('.spot .body .warnnote')).toHaveText('Official warnings not checked.');
    await expect(page.locator('.warnnote')).toHaveCount(1);
  });

  test('warnings note when the warnings are missing or older than the forecast', async ({ page }) => {
    await savedForecast(page, 'mid', Date.UTC(2026, 10, 24, 9));
    await open(page, 'offline');
    await expect(page.locator('.warnnote')).toHaveText('Official warnings not checked.');
    await page.evaluate(() => localStorage.setItem('pico-warn-v1', JSON.stringify({ at: Date.UTC(2026, 10, 24, 4), list: [] })));
    await page.reload();
    await expect(page.locator('.warnnote')).toHaveText('Official warnings not checked since Tue 03:00.');
  });

  test('the list is headed Other spots, whatever the window', async ({ page }) => {
    /* 00:00 UTC on 25 Nov is 23:00 on 24 Nov in the Azores; the window is 3 h. */
    await open(page, 'mid', '2026-11-25T00:00:00Z');
    await expect(page.locator('.ranked h3')).toHaveText('Other spots');
  });

  test('Enter on a card opens the spot, and Back returns focus to the card', async ({ page }) => {
    await open(page);
    const third = cards(page).nth(2), id = await third.getAttribute('data-spot');
    await third.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#/spot/${id}$`));
    await page.goBack();
    await expect(page).toHaveURL(/#\/$|:4173\/$/);
    await expect(page.locator(`.cards .card[data-spot="${id}"]`)).toBeFocused();
  });

  test('the scrubber says which spot its strip shows', async ({ page }) => {
    await open(page);
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid'), manual: null, warnings: [], gps: null };
    await otherTime(page);
    await expect(page.locator('.strip-at')).toHaveText('at ' + rankSpots(T10, 3, '', ctx)[0].spot.name);
  });

  test('the scrubber follows the spot the headline names, the top of the window ranking', async ({ page }) => {
    /* At 18:00 UTC on 24 Nov the engine summary (right now) would name Madalena, while the 3 h window ranks Ponta first. */
    const T = Date.UTC(2026, 10, 24, 18);
    const ctx: CondCtx = { source: 'live', live: fixtureFor('mid'), manual: null, warnings: [], gps: null };
    const w = whenAt(T), s = summary(w, SPOTS.map((sp, i) => spotCond(sp, i, w, ctx)), ctx, { followNow: true, fish: '', spot: 0 });
    const top = rankSpots(T, 3, '', ctx)[0];
    expect(s.kind === 'best' && s.i).not.toBe(top.i);
    await open(page, 'mid', '2026-11-24T18:00:00Z');
    await expect(head(page).getByRole('heading', { level: 3 })).toContainText(top.spot.name);
    await otherTime(page);
    await expect(page.locator('.strip-at')).toHaveText('at ' + top.spot.name);
  });

  test('the presets row sticks at the top; Other time… opens the full bar under it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const row = page.locator('.presets > .row'), bar = page.getByRole('region', { name: 'When' });
    await expect(bar).toHaveCount(0);
    await expect(row.locator('.readout')).toHaveText('Tue 24 Nov · 09:00–12:00');
    const r0 = (await row.boundingBox())!, m0 = (await page.locator('.mapbox').boundingBox())!;
    expect(m0.y).toBeGreaterThanOrEqual(r0.y + r0.height - 1);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await expect.poll(async () => (await row.boundingBox())!.y).toBeLessThanOrEqual(1);
    const r = (await row.boundingBox())!;
    expect(r.height).toBeLessThanOrEqual(100);
    /* The cards show under the row. */
    const visible = await cards(page).evaluateAll((els, bottom) => els.filter(e => {
      const b = e.getBoundingClientRect();
      return b.top >= bottom - 1 && b.top < window.innerHeight;
    }).length, r.y + r.height);
    expect(visible).toBeGreaterThan(0);
    /* A focused card is kept below the row (scroll-padding-top follows its height). */
    const last = cards(page).last();
    await last.focus();
    const rb = (await row.boundingBox())!, lb = (await last.boundingBox())!;
    expect(lb.y).toBeGreaterThanOrEqual(rb.y + rb.height - 1);
    /* Other time… opens the full bar under the row. */
    await otherTime(page);
    await expect(bar).toBeVisible();
  });

  test('with Other time… open, only the preset row sticks; the full bar scrolls away at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    const row = page.locator('.presets > .row'), strip = page.getByRole('group', { name: 'Day' });
    await otherTime(page);
    await expect(strip).toBeInViewport();
    await page.mouse.wheel(0, 600);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThanOrEqual(590);
    await expect.poll(async () => (await row.boundingBox())!.y).toBeLessThanOrEqual(1);
    const r = (await row.boundingBox())!;
    expect(r.height).toBeLessThanOrEqual(120);
    await expect(strip).not.toBeInViewport();
    /* scroll-padding-top tracks the row alone. */
    const pad = await page.evaluate(() => parseFloat(document.documentElement.style.scrollPaddingTop));
    expect(Math.abs(pad - r.height)).toBeLessThanOrEqual(1);
  });

  test('the chosen spot is marked current on the map and in the list', async ({ page }) => {
    await open(page);
    await expect(page.locator('.map .mk[aria-current="true"]')).toHaveCount(1);
    await expect(page.locator('.map .mk[data-spot="madalena"]')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.cards .card[aria-current="true"]')).toHaveCount(1);
    await expect(page.locator('.cards .card[data-spot="madalena"]')).toHaveAttribute('aria-current', 'true');
  });

  test('a focused card keeps focus when the ranking re-orders', async ({ page }) => {
    await open(page, 'mid', NOV, './?test');
    /* The list is the ranking from 2 down (the top spot is the headline). */
    const order = (live: Live) => rankSpots(T10, 3, '', { source: 'live', live, manual: null, warnings: [], gps: null }).map(r => r.spot.id).slice(1);
    /* The listed card that moves furthest, so the keyed list has to move the focused card itself. */
    const before = order(fixtureFor('mid')), after = order(fixtureFor('long'));
    const both = before.filter(x => after.includes(x));
    const id = both.reduce((a, x) => (Math.abs(after.indexOf(x) - before.indexOf(x)) > Math.abs(after.indexOf(a) - before.indexOf(a)) ? x : a));
    expect(Math.abs(after.indexOf(id) - before.indexOf(id))).toBeGreaterThanOrEqual(3);
    await expect(cards(page).nth(before.indexOf(id))).toHaveAttribute('data-spot', id);
    await page.locator(`.cards .card[data-spot="${id}"]`).focus();
    await mockNetwork(page, 'long');
    await page.evaluate(() => (window as unknown as { pico: { refresh(e: boolean): Promise<void> } }).pico.refresh(true));
    await expect(cards(page).nth(after.indexOf(id))).toHaveAttribute('data-spot', id);
    await expect(page.locator(`.cards .card[data-spot="${id}"]`)).toBeFocused();
  });

  test('the IPMA banner is loud: Unsafe colour border, tint and label', async ({ page }) => {
    await mockNetwork(page, 'mid', WARN);
    await freeze(page, NOV);
    await page.goto('./');
    const b = page.locator('.warnbanner');
    await expect(b).toBeVisible();
    const st = await b.evaluate(e => {
      const cs = getComputedStyle(e), bad = getComputedStyle(document.documentElement).getPropertyValue('--bad').trim();
      const probe = document.createElement('i'); probe.style.color = bad; document.body.appendChild(probe);
      const badRgb = getComputedStyle(probe).color; probe.remove();
      return { top: cs.borderTopColor, left: cs.borderLeftColor, bg: cs.backgroundColor, strong: getComputedStyle(e.querySelector('strong')!).color, badRgb };
    });
    expect(st.top).toBe(st.badRgb);
    expect(st.left).toBe(st.badRgb);
    expect(st.strong).toBe(st.badRgb);
    expect(st.bg).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('no horizontal scroll at 360 px, and cards are 44 px targets', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    for (const c of await cards(page).all()) expect((await c.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    for (const t of [page.locator('a.headline.go'), page.locator('.better button'), page.getByRole('link', { name: 'See the week' })]) {
      for (const el of await t.all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('no horizontal scroll at 360 px with the better line and the unsafe card', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await mockNetwork(page, 'mid', WARN);
    await freeze(page, NOV);
    await page.goto('./');
    await expect(page.getByRole('button', { name: /^Better:/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await mockNetwork(page, 'rough');
    await page.reload();
    await expect(page.locator('.headline.bad')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('at 900 px and wider the headline and map sit beside the list', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await open(page);
    const h = (await head(page).boundingBox())!, m = (await page.locator('.mapbox').boundingBox())!, l = (await page.locator('.ranked').boundingBox())!;
    expect(m.y).toBeGreaterThan(h.y);
    expect(Math.abs(h.x - m.x)).toBeLessThan(2);
    expect(l.x).toBeGreaterThanOrEqual(m.x + m.width);
    expect(Math.abs(l.y - h.y)).toBeLessThan(80);
  });

  test('at 900 px and wider and tall enough, the headline and map stay below the preset row while the list scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page);
    await page.mouse.wheel(0, 5000);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
    const box = () => page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return { head: r('.headline').top, main: r('.main').bottom, row: r('.presets .row').bottom, tab: r('.tabbar').top };
    });
    const b = await box();
    expect(b.head).toBeGreaterThanOrEqual(b.row);
    expect(b.head).toBeLessThan(b.row + 40);
    expect(b.main).toBeLessThanOrEqual(b.tab);
    /* Too short a window: the column scrolls with the page as on a phone. */
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.mouse.wheel(0, 5000);
    await expect.poll(() => page.locator('.main').evaluate(e => getComputedStyle(e).position)).toBe('static');
    expect((await box()).head).toBeLessThan(0);
  });

  test('the headline column does not stick when it is taller than the room under the preset row', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 760 });
    await open(page, 'offline');
    await expect(verdict(page)).toBeVisible();
    await expect(page.locator('.main')).not.toHaveClass(/\bfits\b/);
    await expect.poll(() => page.locator('.main').evaluate(e => getComputedStyle(e).position)).toBe('static');
  });

  test('marker colours cross-fade, except with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page);
    const dur = () => page.locator('.map .mk .shape').first().evaluate(e => parseFloat(getComputedStyle(e).transitionDuration));
    expect(await dur()).toBeGreaterThan(0.1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await dur()).toBeLessThan(0.01);
  });
});
