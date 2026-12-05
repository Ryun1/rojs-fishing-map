import { expect, test } from 'vitest';
import { SPOTS } from '../../src/engine/data';
import { spotCond, type CondCtx, type Warning } from '../../src/engine/conditions';
import { rankSpots, type Cell, type WeekDay } from '../../src/engine/forecast';
import { hm, localMidnight, whenAt, whenLocal } from '../../src/engine/time';
import { sunTimes } from '../../src/engine/sky';
import { FIXTURES, liveFixture } from '../engine/fixtures';
import { FAIAL, PICO, SAO_JORGE, VIEWBOX } from '../../src/ui/map-paths';
import { bestOrTomorrow, bestText, bestTime, bestTimeFor, betterSlot, cardLine, compactCard, dials, fishableIn, headline, markerLabel, rankMsg, sunUtc, warnBanner, warnNote, worstText } from '../../src/ui/home';
import { fishPhoto } from '../../src/ui/fish';
import { readFileSync } from 'node:fs';

const live = liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.mid);
const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };

test('the map paths are the legacy ones, unchanged', () => {
  const html = readFileSync('tests/legacy/index.html', 'utf8');
  expect(html).toContain('viewBox="' + VIEWBOX + '"');
  for (const d of [FAIAL, SAO_JORGE, PICO]) expect(html).toContain('d="' + d + '"');
});

test('card text: best fish and worst reason; Poor and Unsafe cards are compact, with no fish line', () => {
  const r = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', ctx);
  const mad = r.find((x) => x.spot.id === 'madalena')!;
  expect(mad.level).toBe(1);
  expect(compactCard(mad)).toBe(false);
  expect(cardLine(mad)).toBe('White seabream 84 at 11:00');
  expect(worstText(mad)).toBe('At worst: Waves about 0.9 m here; Fair from 0.7 m.');
  /* A Poor spot has a fish score, but its card shows only the reason. */
  const poor = r.find((x) => x.level === 2)!;
  expect(poor.score).not.toBeNull();
  expect(compactCard(poor)).toBe(true);
  expect(cardLine(poor)).toBe('');
  expect(worstText(poor)).toMatch(/^At worst: .+/);
  const rough = liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.rough);
  const u = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', { ...ctx, live: rough })[0];
  expect(u.level).toBe(3);
  expect(compactCard(u)).toBe(true);
  expect(cardLine(u)).toBe('');
  const none = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', { ...ctx, live: null })[0];
  expect(compactCard(none)).toBe(false);
  expect(cardLine(none)).toBe('');
  expect(worstText(none)).toBeNull();
});

test('rank message only when no spot has a forecast for the window', () => {
  const none = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', { ...ctx, live: null });
  expect(rankMsg(none, false)).toBe('No forecast loaded. Refresh the forecast, or enter conditions by hand under About.');
  expect(rankMsg(none, true)).toBe('The loaded forecast does not cover this window.');
  expect(rankMsg(rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', ctx), true)).toBeNull();
});

test('warning banner (legacy renderWarnBanner)', () => {
  const w: Warning[] = [{ awarenessLevelID: 'yellow', awarenessTypeName: 'Agitação Marítima', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: '2026-11-26T00:00:00' },
    { awarenessLevelID: 'orange', awarenessTypeName: 'Vento', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: 'soon' }];
  expect(warnBanner(w)).toBe('sea state (yellow) until Wed 25 Nov, 23:00; wind (orange).');
  expect(warnBanner([])).toBeNull();
  expect(warnBanner([{ ...w[0], awarenessTypeName: 'Trovoada', awarenessLevelID: 'orange' }])).toBe('thunderstorm (orange) until Wed 25 Nov, 23:00.');
});

test('warnings note (legacy test "warnings note")', () => {
  expect(warnNote(null, live)).toBe('Official warnings not checked.');
  expect(warnNote(live.at - 5 * 3600000, live)).toMatch(/^Official warnings not checked since \w{3} \d\d:\d\d\.$/);
  expect(warnNote(live.at - 5 * 3600000, live)).toBe('Official warnings not checked since Tue 03:00.');
  expect(warnNote(live.at, live)).toBe('');
  expect(warnNote(live.at - 5 * 3600000, null)).toBe('');
});

test('wind and sea dials: the mean wind and the biggest swell (legacy drawMap)', () => {
  const w = whenAt(Date.UTC(2026, 10, 24, 12)), conds = SPOTS.map((s, i) => spotCond(s, i, w, ctx));
  const d = dials(conds);
  expect(d.wind).toEqual({ from: 225, label: 'Wind F5' });
  expect(d.sea).toEqual({ from: 315, label: 'Sea 1.0 m' });
  const none = dials(SPOTS.map((s, i) => spotCond(s, i, w, { ...ctx, live: null })));
  expect(none).toEqual({ wind: null, sea: null });
});

test('marker names', () => {
  expect(markerLabel('Madalena', 1)).toBe('Madalena, Fair');
  expect(markerLabel('Madalena', null)).toBe('Madalena, no forecast');
});

test('fish photos come from img/, and the moray has none', () => {
  expect(fishPhoto('sargo')).toMatch(/img\/sargo\.jpg$/);
  expect(fishPhoto('moray')).toBeNull();
});

/* ---------- Headline rules (spec sections 5 and 5a) ---------- */
const HALF = 1800000;
/* Local midnight of Tue 24 Nov 2026 (the Azores are UTC-1 in November). */
const M = Date.UTC(2026, 10, 24, 1);
const SUN = { rise: M + 15 * HALF, set: M + 35 * HALF };
/** 48 synthetic cells for the local day; lv(k) gives cell k's level. */
const cells = (lv: (k: number) => number | null): Cell[] =>
  Array.from({ length: 48 }, (_, k) => ({ utc: M + k * HALF, t: k * 30, level: lv(k), score: null }));

test('local midnight of the synthetic day', () => {
  expect(localMidnight(2026, 11, 24)).toBe(M);
});

test('bestTime: the longest run at the best level', () => {
  const c = cells((k) => (k >= 30 && k <= 33 ? 0 : 1));
  expect(bestTime(c, M + 20 * HALF, SUN)).toMatchObject({ level: 0, label: '15:00–17:00', tomorrow: false });
});

test('bestTime: earliest on a tie', () => {
  const c = cells((k) => ([16, 17, 30, 31].includes(k) ? 0 : 1));
  expect(bestTime(c, M, SUN)).toMatchObject({ level: 0, label: '08:00–09:00' });
});

test('bestTime: longer beats earlier', () => {
  const c = cells((k) => ((k >= 16 && k <= 17) || (k >= 24 && k <= 27) ? 0 : 1));
  expect(bestTime(c, M, SUN)).toMatchObject({ level: 0, label: '12:00–14:00' });
});

test('bestTime: covers the rest of daylight', () => {
  expect(bestTime(cells(() => 1), M + 34 * HALF, SUN)).toMatchObject({ level: 1, label: 'until sunset' });
});

test('bestTime: "until sunset" only when the run reaches sunset through every daylight cell', () => {
  /* Fair then Unsafe before sunset: the Fair run stops at 15:00. */
  expect(bestTime(cells((k) => (k >= 30 ? 3 : 1)), M, SUN)).toMatchObject({ level: 1, label: '07:30–15:00' });
  /* Unsafe from sunrise, then Fair to sunset: the run doesn't start at the first daylight cell. */
  expect(bestTime(cells((k) => (k <= 27 ? 3 : 1)), M, SUN)).toMatchObject({ level: 1, label: '14:00–17:30' });
  /* An unrated daylight cell breaks "until sunset" too. */
  expect(bestTime(cells((k) => (k === 34 ? null : 1)), M + 30 * HALF, SUN)).toMatchObject({ label: '15:00–17:00' });
});

test('bestTime: the cell in progress counts', () => {
  const c = cells((k) => (k === 20 ? 0 : 1));
  expect(bestTime(c, M + 20 * HALF + 600000, SUN)).toMatchObject({ level: 0, label: '10:00–10:30' });
});

test('bestTime: null after sunset, or when all is Unsafe or unrated', () => {
  expect(bestTime(cells(() => 1), M + 36 * HALF, SUN)).toBeNull();
  expect(bestTime(cells(() => 3), M, SUN)).toBeNull();
  expect(bestTime(cells(() => null), M, SUN)).toBeNull();
});

test('bestText', () => {
  /* Today is Tue 24 Nov; the best time on the day after the chosen one (Wed 25 Nov) is tomorrow. */
  const now = whenLocal('2026-11-24', '10:00').utc, wed = whenLocal('2026-11-25', '07:00').utc;
  const b = { level: 1, from: now, to: now, label: '06:00–09:00', tomorrow: false };
  expect(bestText(1, b, now)).toBe('best 06:00–09:00');
  expect(bestText(1, { ...b, level: 0, label: '15:00–17:00' }, now)).toBe('Good 15:00–17:00');
  expect(bestText(1, { ...b, level: 0, from: wed, label: '07:00–10:00', tomorrow: true }, now)).toBe('Tomorrow Good 07:00–10:00');
  /* "until sunset" always names its level (spec section 5). */
  expect(bestText(1, { ...b, label: 'until sunset' }, now)).toBe('Fair until sunset');
  expect(bestText(1, { ...b, level: 0, from: wed, label: 'until sunset', tomorrow: true }, now)).toBe('Tomorrow Good until sunset');
});

test('bestText: the day word is relative to today, not to the chosen day', () => {
  /* Chosen Wed 25 Nov (the Tomorrow preset) after sunset, so the best time is on Thu 26 Nov: that is not tomorrow. */
  const now = whenLocal('2026-11-24', '10:00').utc, thu = whenLocal('2026-11-26', '07:00').utc;
  const b = { level: 0, from: thu, to: thu + 3 * 3600000, label: '07:00–10:00', tomorrow: true };
  expect(bestText(1, b, now)).toBe('Thu Good 07:00–10:00');
  /* Late on Tue, a Wed best time is tomorrow. */
  expect(bestText(1, { ...b, from: whenLocal('2026-11-25', '07:00').utc }, whenLocal('2026-11-24', '23:00').utc)).toBe('Tomorrow Good 07:00–10:00');
});

test('bestText: a best time on the chosen day gets a day word when that day is not today', () => {
  /* Today is Tue 24 Nov; the Tomorrow preset picks Wed 25 Nov and its best time is that day (tomorrow: false). */
  const now = whenLocal('2026-11-24', '10:00').utc, wed = whenLocal('2026-11-25', '07:00').utc;
  const b = { level: 0, from: wed, to: wed + 3 * 3600000, label: '07:00–10:00', tomorrow: false };
  expect(bestText(0, b, now)).toBe('Tomorrow best 07:00–10:00');
  expect(bestText(0, { ...b, from: whenLocal('2026-11-27', '07:00').utc }, now)).toBe('Fri best 07:00–10:00');
});

test('fishableIn', () => {
  expect(fishableIn(cells((k) => (k >= 20 && k <= 21 ? 1 : 3)), M + 20 * HALF, M + 26 * HALF)).toBe('fishable until 11:00');
  expect(fishableIn(cells((k) => (k === 25 ? 1 : 3)), M + 20 * HALF, M + 26 * HALF)).toBe('fishable from 12:30');
  expect(fishableIn(cells(() => 3), M + 20 * HALF, M + 26 * HALF)).toBeNull();
});

/** Seven WeekDays from Tue 24 Nov 2026, every spot Fair in every slot. */
function week(): WeekDay[] {
  return Array.from({ length: 7 }, (_, k): WeekDay => {
    const dt = new Date(Date.UTC(2026, 10, 24 + k));
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    return { y, m, d, date: y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'), k, conf: 0, row: SPOTS.map(() => [1, 1, 1]) };
  });
}

test('betterSlot: the earliest later slot that beats the window', () => {
  const from = whenLocal('2026-11-24', '10:00').utc;
  let days = week(); days[2].row[2][0] = 0;
  expect(betterSlot(days, from, 3, null, from)).toMatchObject({ kind: 'better', slot: 0, si: 2, level: 0, label: 'Better: Thu morning at ' + SPOTS[2].name });
  days = week(); days[0].row[1][2] = 0;
  expect(betterSlot(days, from, 3, null, from)).toMatchObject({ kind: 'better', label: 'Better: This evening at ' + SPOTS[1].name });
  days = week(); days[1].row[0][0] = 0;
  expect(betterSlot(days, from, 3, null, from)).toMatchObject({ kind: 'better', label: 'Better: Tomorrow morning at ' + SPOTS[0].name });
  days = week(); days.forEach((dd) => { dd.row = SPOTS.map(() => [0, 0, 0]); });
  expect(betterSlot(days, from, 3, null, from)).toEqual({ kind: 'best' });
  /* Tue afternoon overlaps the 10:00–13:00 window, so it sets the baseline instead of being a candidate. */
  days = week(); days[0].row[0][1] = 0;
  expect(betterSlot(days, from, 3, null, from)).toEqual({ kind: 'best' });
});

test('betterSlot: the day words are relative to today, not to the chosen day', () => {
  /* Chosen Wed 25 Nov 10:00 (the Tomorrow preset) while today is Tue 24 Nov. */
  const from = whenLocal('2026-11-25', '10:00').utc, now = whenLocal('2026-11-24', '10:00').utc;
  let days = week(); days[1].row[1][2] = 0;
  expect(betterSlot(days, from, 3, null, now)).toMatchObject({ kind: 'better', label: 'Better: Tomorrow evening at ' + SPOTS[1].name });
  days = week(); days[2].row[0][0] = 0;
  expect(betterSlot(days, from, 3, null, now)).toMatchObject({ kind: 'better', label: 'Better: Thu morning at ' + SPOTS[0].name });
});

test('betterSlot: null levels never count', () => {
  const from = whenLocal('2026-11-24', '10:00').utc, days = week();
  days[3].row = SPOTS.map(() => [null, null, null]);
  days[4].row[0][0] = 0;
  const b = betterSlot(days, from, 3, null, from);
  expect(b).toMatchObject({ kind: 'better', label: 'Better: Sat morning at ' + SPOTS[0].name });
  expect(b && b.kind === 'better' ? b.day : null).toBe(days[4]);
});

test('betterSlot: the window level caps the baseline, so a later slot at that level is not better', () => {
  /* The 10:00–13:00 window is Good (fallback 0) while the slots it overlaps are Fair over their 6 h. */
  const from = whenLocal('2026-11-24', '10:00').utc, days = week();
  days[1].row[0][0] = 0;
  expect(betterSlot(days, from, 3, 0, from)).toEqual({ kind: 'best' });
  expect(betterSlot(days, from, 3, 1, from)).toMatchObject({ kind: 'better', label: 'Better: Tomorrow morning at ' + SPOTS[0].name });
});

test('betterSlot: a night window uses the fallback baseline', () => {
  const from = whenLocal('2026-11-24', '23:00').utc, days = week();
  days[1].row[0][1] = 0;
  expect(betterSlot(days, from, 3, 1, from)).toMatchObject({ kind: 'better', label: 'Better: Tomorrow afternoon at ' + SPOTS[0].name });
  expect(betterSlot(days, from, 3, null, from)).toBeNull();
  expect(betterSlot(null, from, 3, 1, from)).toBeNull();
  expect(betterSlot([], from, 3, 1, from)).toBeNull();
});

test('bestOrTomorrow: tomorrow only when no daylight is left today', () => {
  const D = 48 * HALF, tomorrowCells = (lv: (k: number) => number | null): Cell[] => cells(lv).map((c) => ({ ...c, utc: c.utc + D }));
  const next = () => ({ cells: tomorrowCells((k) => (k >= 20 && k <= 23 ? 0 : 1)), sun: { rise: SUN.rise + D, set: SUN.set + D } });
  /* After sunset: tomorrow's best, from sunrise. */
  expect(bestOrTomorrow({ cells: cells(() => 1), sun: SUN }, M + 36 * HALF, next)).toMatchObject({ level: 0, label: '10:00–12:00', tomorrow: true });
  /* Daylight left but all of it Unsafe or unrated: null, not tomorrow. */
  expect(bestOrTomorrow({ cells: cells((k) => (k < 30 ? 1 : k < 33 ? 3 : null)), sun: SUN }, M + 30 * HALF, next)).toBeNull();
  /* Daylight left with a fishable cell: today. */
  expect(bestOrTomorrow({ cells: cells(() => 1), sun: SUN }, M + 30 * HALF, next)).toMatchObject({ level: 1, label: 'until sunset', tomorrow: false });
});

test('sunUtc is right on the day the clocks go back', () => {
  const s = SPOTS[0], st = sunTimes(2026, 10, 25, s.lat, s.lon);
  expect(sunUtc(s, 2026, 10, 25).rise).toBe(whenLocal('2026-10-25', hm(st.rise)).utc);
  expect(sunUtc(s, 2026, 10, 25).set).toBe(whenLocal('2026-10-25', hm(st.set)).utc);
});

test('bestTimeFor after sunset looks at tomorrow', () => {
  const b = bestTimeFor(SPOTS[0], 0, whenAt(Date.UTC(2026, 10, 24, 20)), ctx, null);
  expect(b).not.toBeNull();
  expect(b!.tomorrow).toBe(true);
  expect(b!.label).toMatch(/^(\d\d:\d\d–\d\d:\d\d|until sunset)$/);
});

test('headline follows ranked[0]', () => {
  const at = Date.UTC(2026, 10, 24, 12), when = whenAt(at);
  const ranked = rankSpots(at, 3, '', ctx);
  const h = headline(ranked, when, 3, ctx, null);
  expect(h).toMatchObject({ kind: 'go', r: ranked[0] });
  expect(h.kind === 'go' ? h.fish.length : 0).toBe(2);
  const rctx = { ...ctx, live: liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.rough) };
  expect(headline(rankSpots(at, 3, '', rctx), when, 3, rctx, null)).toMatchObject({ kind: 'unsafe', allRated: true });
  /* A spot with no forecast ranks below the Unsafe ones: then not every spot is rated. */
  const ur = rankSpots(at, 3, '', rctx); ur[ur.length - 1] = { ...ur[ur.length - 1], level: null };
  expect(headline(ur, when, 3, rctx, null)).toMatchObject({ kind: 'unsafe', allRated: false });
  const nctx = { ...ctx, live: null };
  expect(headline(rankSpots(at, 3, '', nctx), when, 3, nctx, null)).toEqual({ kind: 'none' });
});
