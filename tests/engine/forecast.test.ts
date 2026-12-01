import { expect, test } from 'vitest';
import golden from '../golden/forecast.json';
import { SPECIES, SPOTS } from '../../src/engine/data';
import { spotCond } from '../../src/engine/conditions';
import type { CondCtx, Live, ManualValues, RatedCond, Warning } from '../../src/engine/conditions';
import { anomText, ctxFor, scoreFor, signed, sstNormal, topMean } from '../../src/engine/species';
import { compareRanked, compareSpots, leadConf, bestPerFish, dayTimeline, fishWeek, fishWindows, nextStretch, rankSpots, stretches, summary, weekData } from '../../src/engine/forecast';
import { bestTimes, bestTimesParts, summaryParts } from '../../src/engine/text';
import { whenAt, whenLocal } from '../../src/engine/time';
import { expectGoldenEqual } from './golden';
import { buildForecastGolden } from './golden-build';
import { FIXTURES, FIXTURE_NAMES, TIMES, WARN, fixtureLive, liveFixture } from './fixtures';
import type { FixtureVals } from './fixtures';

type G = Record<string, {
  rankSpots: Record<string, unknown>; dayTimeline: Record<string, unknown>; nextStretch: Record<string, string>; weekData: unknown;
  summary: Record<string, string>; besttimes: Record<string, string>; weekData7: unknown; nextStretch7: Record<string, string>;
}>;
const GF = golden as unknown as G;
const iso = (u: number): string => new Date(u).toISOString().slice(0, 16) + 'Z';
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
/* textContent of the parts as the DOM would give it: concatenated with nothing between them. */
const text = (parts: string[]): string => norm(parts.join(''));
const NOW = Date.UTC(2026, 10, 24, 9);
const T12 = Date.UTC(2026, 10, 24, 12);
const live = (l: Live | null, warnings: Warning[] = [], source: 'live' | 'manual' = 'live', manual: ManualValues | null = null): CondCtx =>
  ({ source, live: l, manual, warnings, gps: null });
const condsAt = (u: number, ctx: CondCtx) => SPOTS.map((s, i) => spotCond(s, i, whenAt(u), ctx));

/* ---------- Golden equality ---------- */
const built = buildForecastGolden();

test('golden rankSpots, dayTimeline and nextStretch', () => {
  for (const name of FIXTURE_NAMES) {
    const g = GF[name], b = built[name] as unknown as G[string];
    expectGoldenEqual(b.rankSpots, g.rankSpots, name + ' rankSpots');
    expectGoldenEqual(b.dayTimeline, g.dayTimeline, name + ' dayTimeline');
    expectGoldenEqual(b.nextStretch, g.nextStretch, name + ' nextStretch');
  }
});

test('golden weekData', () => {
  for (const name of FIXTURE_NAMES) expectGoldenEqual(built[name].weekData, GF[name].weekData, name + ' weekData');
});

test('golden weekData7 and nextStretch7', () => {
  for (const name of FIXTURE_NAMES) {
    expectGoldenEqual(built[name].weekData7, GF[name].weekData7, name + ' weekData7');
    expectGoldenEqual(built[name].nextStretch7, GF[name].nextStretch7, name + ' nextStretch7');
  }
});

test('golden summary and best-times text', () => {
  let n = 0;
  for (const name of FIXTURE_NAMES) {
    const g = GF[name], b = built[name] as unknown as G[string];
    for (const key of Object.keys(g.summary)) { expect(b.summary[key], name + ' summary ' + key).toBe(g.summary[key]); n++; }
    expect(Object.keys(b.summary).sort(), name + ' summary keys').toEqual(Object.keys(g.summary).sort());
    expectGoldenEqual(b.besttimes, g.besttimes, name + ' besttimes');
  }
  expect(n).toBe(FIXTURE_NAMES.length * TIMES.length * SPOTS.length * 2);
});

/* ---------- Ported from tests/forecast.test.js ---------- */
const CALM: FixtureVals = FIXTURES.calm;
/* A swell that the exposure model lets through: 3.0 m from the middle of the spot's first open sector. */
function unsafeFor(i: number): FixtureVals {
  const s = SPOTS[i].open[0], a = s[0];
  let b = s[1];
  if (b < a) b += 360;
  return { wave: 3.0, waveDir: ((a + b) / 2) % 360, per: 8, wind: 8, windDir: 90, gust: 12, sst: 19 };
}
const calmLive = (fn?: (s: number, h: number) => FixtureVals | null): Live =>
  liveFixture(Date.UTC(2026, 10, 24, 0), 48, (s, h) => (fn ? fn(s, h) || CALM : CALM));
const redWarn = (): Warning => ({ awarenessLevelID: 'red', awarenessTypeName: 'Agitação Marítima', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: '2026-11-25T00:00:00' });
const MANUAL: ManualValues = { sst: 19, waveH: 1.8, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 };

test('ranks by window value, Unsafe spots below, no forecast last', () => {
  const ctx = live(calmLive((s) => (s === 2 ? unsafeFor(2) : s === 0 ? { wave: 0.2, waveDir: 315, per: 8, wind: 45, windDir: 90, gust: 55, sst: 19 } : null)));
  const r = rankSpots(T12, 3, '', ctx);
  expect(r.length).toBe(SPOTS.length);
  const last = r[r.length - 1];
  expect(last.spot.id).toBe(SPOTS[2].id); expect(last.level).toBe(3); expect(last.score).toBe(null);
  expect(r.filter((x) => x.spot.id === SPOTS[0].id)[0].level).toBe(2);
  const safe = r.filter((x) => x.level !== 3);
  for (let k = 1; k < safe.length; k++) expect(safe[k - 1].value as number).toBeGreaterThanOrEqual(safe[k].value as number);
  const nf = rankSpots(Date.UTC(2031, 0, 1), 3, '', live(calmLive()));
  nf.forEach((x) => { expect(x.level).toBe(null); expect(x.value).toBe(null); });
});

test('compareRanked: a Good-and-Fair high scorer beats an all-Good low scorer; Unsafe below all; no forecast last', () => {
  const w = (name: string, level: number | null, value: number | null) => ({ level, value, spot: { name } as never } as never as Parameters<typeof compareRanked>[0]);
  const list = [w('nof', null, null), w('unsafeHigh', 3, 90), w('goodLow', 0, 20), w('mixedHigh', 0, 60), w('poorMid', 2, 30)];
  expect(list.sort(compareRanked).map((x) => x.spot.name)).toEqual(['mixedHigh', 'poorMid', 'goodLow', 'unsafeHigh', 'nof']);
});

test('compareRanked: equal values put the safer worst level first, then the name', () => {
  const w = (name: string, level: number | null, value: number | null) => ({ level, value, spot: { name } as never } as never as Parameters<typeof compareRanked>[0]);
  const list = [w('a fair', 1, 50), w('b poor', 2, 50), w('c good', 0, 50), w('d good', 0, 50)];
  expect(list.sort(compareRanked).map((x) => x.spot.name)).toEqual(['c good', 'd good', 'a fair', 'b poor']);
});

test('with a fish picked, value is the level-weighted mean of that fish rel', () => {
  const ctx = live(calmLive()), W = [1, 0.75, 0.4, 0];
  const one = rankSpots(T12, 3, 'bogue', ctx).find((x) => x.i === HARB)!;
  const cells = [0, 1, 2, 3, 4, 5].map((k) => {
    const w = whenAt(T12 + k * 1800000), c = spotCond(SPOTS[HARB], HARB, w, ctx) as RatedCond;
    return W[c.rating.level] * relOf('bogue', HARB, w.utc, ctx);
  });
  expect(one.value).toBeCloseTo(cells.reduce((a, b) => a + b, 0) / cells.length, 9);
});

test('value weights levels and counts Unsafe cells as 0 in the mean', () => {
  const calm = rankSpots(T12, 3, '', live(calmLive()));
  calm.forEach((x) => { if (x.level === 0) expect(x.value as number).toBeGreaterThan(0); });
  const mixed = rankSpots(T12, 3, '', live(calmLive((s, h) => (s === 1 && h === 13 ? unsafeFor(1) : null))));
  const e = mixed.filter((x) => x.i === 1)[0], c = calm.filter((x) => x.i === 1)[0];
  expect(e.level).toBe(3); expect(e.value as number).toBeLessThan(c.value as number);
  expect(mixed.indexOf(e)).toBe(mixed.length - 1 - mixed.filter((x) => x.level === 3 && x.i !== 1 && (x.value as number) < (e.value as number)).length);
});

test('worst half hour wins', () => {
  const r = rankSpots(T12, 3, '', live(calmLive((s, h) => (s === 1 && h === 13 ? unsafeFor(1) : null))));
  const e = r.filter((x) => x.i === 1)[0];
  expect(e.level).toBe(3);
  /* The half hours either side now blend the bad hour with a calm one, so only the bad hour itself is ruled out. */
  expect(e.at).not.toBe(Date.UTC(2026, 10, 24, 13));
});

test('picked species', () => {
  const id = SPECIES[0].id, r = rankSpots(T12, 3, id, live(calmLive()));
  r.forEach((x) => { if (x.score !== null) expect(x.sp?.id).toBe(id); });
  expect(r.some((x) => x.score !== null)).toBe(true);
});

test('partial window', () => {
  const r = rankSpots(Date.UTC(2026, 10, 24, 22), 3, '', live(liveFixture(Date.UTC(2026, 10, 24, 0), 24, () => CALM)));
  expect(r[0].samples).toBe(6); expect(r[0].missing).toBe(3); expect(r[0].level).not.toBe(null);
});

test('all unsafe under a red warning', () => {
  const r = rankSpots(T12, 3, '', live(calmLive(), [redWarn()]));
  expect(r.length).toBe(SPOTS.length);
  r.forEach((x) => { expect(x.level).toBe(3); expect(x.score).toBe(null); });
});

test('manual mode', () => {
  const r = rankSpots(T12, 3, '', live(null, [], 'manual', MANUAL));
  expect(r.length).toBe(SPOTS.length);
  r.forEach((x) => expect(x.level).not.toBe(null));
});

test('no forecast: nothing rated, no timeline levels', () => {
  const ctx = live(null);
  rankSpots(T12, 3, '', ctx).forEach((x) => expect(x.level).toBe(null));
  dayTimeline(SPOTS[0], 0, 2026, 11, 24, '', ctx).forEach((c) => expect(c.level).toBe(null));
});

test('timeline has 48 cells', () => {
  const tl = dayTimeline(SPOTS[0], 0, 2026, 11, 24, '', live(calmLive()));
  expect(tl.length).toBe(48); expect(tl[0].t).toBe(0); expect(tl[47].t).toBe(1410);
});

test('clock change', () => {
  const ctx = live(calmLive());
  expect(dayTimeline(SPOTS[0], 0, 2026, 10, 25, '', ctx).length).toBe(50);
  expect(dayTimeline(SPOTS[0], 0, 2027, 3, 28, '', ctx).length).toBe(46);
});

test('timeline levels follow forecast', () => {
  const tl = dayTimeline(SPOTS[0], 0, 2026, 11, 24, '', live(calmLive((s, h) => (s === 0 && (h === 12 || h === 13) ? unsafeFor(0) : null))));
  const at = (h: number, m: number) => tl.filter((c) => c.utc === Date.UTC(2026, 10, 24, h, m))[0];
  expect(at(12, 0).level).toBe(3); expect(at(12, 30).level).toBe(3); expect(at(13, 0).level).toBe(3); expect(at(16, 0).level).toBe(0);
});

test('timeline species scores', () => {
  const ctx = live(calmLive()), id = SPECIES[0].id;
  dayTimeline(SPOTS[0], 0, 2026, 11, 24, id, ctx).forEach((c) => expect(typeof c.score).toBe('number'));
  dayTimeline(SPOTS[0], 0, 2026, 11, 24, '', ctx).forEach((c) => expect(c.score).toBe(null));
});

test('timeline outside the forecast has no data', () => {
  dayTimeline(SPOTS[0], 0, 2026, 11, 26, SPECIES[0].id, live(calmLive())).forEach((c) => { expect(c.level).toBe(null); expect(c.score).toBe(null); });
});

test('timeline manual', () => {
  dayTimeline(SPOTS[0], 0, 2026, 11, 24, '', live(null, [], 'manual', MANUAL)).forEach((c) => expect(c.level).not.toBe(null));
});

test('best times: stretches, no Moon, selected cell, labels', () => {
  const ctx = live(calmLive()), when = whenLocal('2026-11-24', '10:00');
  const b = bestTimes(when, SPOTS[0], 0, SPECIES[0].id, ctx, 3, NOW);
  expect(b.tl.length).toBe(48);
  expect(b.sel).toBeGreaterThanOrEqual(0);
  expect(b.tl.filter((c) => c.utc + 1800000 > when.utc && c.utc < when.utc + 3 * 3600000).length).toBeGreaterThan(0);
  const t = text(bestTimesParts(b));
  expect(t.indexOf('Good')).toBeGreaterThanOrEqual(0);
  expect(t.indexOf('Moon')).toBe(-1);
  expect(b.stripLabel.indexOf('Fishability: ')).toBe(0);
  expect(b.barsLabel.indexOf(SPECIES[0].name)).toBeGreaterThanOrEqual(0);
  expect(text(bestTimesParts(bestTimes(when, SPOTS[0], 0, '', ctx, 3, NOW))).indexOf('Good')).toBeGreaterThanOrEqual(0);
});

const live4 = (): Live => liveFixture(Date.UTC(2026, 10, 23, 0), 96, () => CALM);

test('all-day stretch reads All day', () => {
  const tl = dayTimeline(SPOTS[0], 0, 2026, 11, 24, '', live(live4()));
  expect(stretches(tl).map((s) => s.label)).toEqual(['All day']);
  const t = text(bestTimesParts(bestTimes(whenLocal('2026-11-24', '10:00'), SPOTS[0], 0, '', live(live4()), 3, NOW)));
  expect(t.indexOf('All day')).toBeGreaterThanOrEqual(0);
  expect(t.indexOf('00:00–00:00')).toBe(-1);
});

test('past the forecast end the summary says so', () => {
  const ctx = live(liveFixture(Date.UTC(2026, 10, 24, 0), 12, () => CALM)), when = whenLocal('2026-11-24', '20:00');
  const conds = SPOTS.map((s, i) => spotCond(s, i, when, ctx));
  conds.forEach((c) => expect(c.rating).toBe(null));
  const sm = summary(when, conds, ctx, { followNow: false, fish: '', spot: 0 });
  expect(sm.kind).toBe('none');
  const parts = summaryParts(sm, when, { followNow: false, manual: false, loading: false, live: true });
  expect(parts[1]).toBe('No forecast for this time');
  expect(text(parts).indexOf('The forecast runs to Tue 24 Nov, 10:00.')).toBeGreaterThanOrEqual(0);
});

test('typed values still rate the spots', () => {
  const ctx = live(null, [], 'manual', MANUAL), when = whenLocal('2026-11-24', '10:00');
  SPOTS.forEach((s, i) => expect(spotCond(s, i, when, ctx).rating).not.toBe(null));
  const sm = summary(when, SPOTS.map((s, i) => spotCond(s, i, when, ctx)), ctx, { followNow: false, fish: '', spot: 0 });
  expect(sm.kind).not.toBe('none');
});

test('flat scores say so instead of All day', () => {
  const sargo = SPECIES.filter((x) => x.id === 'sargo')[0], saved = sargo.time;
  sargo.time = { dawn: 1, day: 1, dusk: 1, night: 1 };
  try {
    const b = bestTimes(whenLocal('2026-11-24', '10:00'), SPOTS[0], 0, 'sargo', live(live4()), 3, NOW);
    expect(b.fish?.flat).not.toBe(null);
    const t = text(bestTimesParts(b));
    expect(t).toMatch(/scores about the same all day \(\d+–\d+\), so no time stands out\./);
    expect(t.indexOf(sargo.name + ' scores about')).toBeGreaterThanOrEqual(0);
    expect(t.indexOf('All day ' + sargo.name)).toBe(-1);
    expect(fishWindows(b.tl, 'sargo')?.top).toEqual([]);
  } finally { sargo.time = saved; }
});

test('best times note names the picked fish', () => {
  const ctx = live(live4()), when = whenLocal('2026-11-24', '10:00');
  expect(text(bestTimesParts(bestTimes(when, SPOTS[0], 0, '', ctx, 3, NOW))).indexOf('Pick a fish above')).toBeGreaterThanOrEqual(0);
  const t = text(bestTimesParts(bestTimes(when, SPOTS[0], 0, SPECIES[0].id, ctx, 3, NOW)));
  expect(t.indexOf('The bars show the ' + SPECIES[0].name + ' score.')).toBeGreaterThanOrEqual(0);
});

test('summary names the best spot and stays off unsafe ones', () => {
  const L = calmLive((s) => (s === 0 ? unsafeFor(0) : null)), when = whenLocal('2026-11-24', '10:00');
  let ctx = live(L);
  const sm = summary(when, SPOTS.map((s, i) => spotCond(s, i, when, ctx)), ctx, { followNow: false, fish: '', spot: 0 });
  expect(sm.kind).toBe('best');
  if (sm.kind !== 'best') return;
  expect(sm.spot.id).not.toBe(SPOTS[0].id);
  expect(sm.level).toBe(0);
  expect(sm.isChosen).toBe(false);
  const parts = summaryParts(sm, when, { followNow: false, manual: false, loading: false, live: true });
  expect(parts).toContain('Show ' + sm.spot.name);
  ctx = live(L, [redWarn()]);
  const sm2 = summary(when, SPOTS.map((s, i) => spotCond(s, i, when, ctx)), ctx, { followNow: false, fish: '', spot: 0 });
  expect(sm2.kind).toBe('unsafe');
  expect(summaryParts(sm2, when, { followNow: false, manual: false, loading: false, live: true })[1]).toBe('Stay off the rocks');
});

test('best spot for each fish leaves out Poor and Unsafe spots', () => {
  const ctx = live(calmLive((s) => (s === 0 ? unsafeFor(0) : null))), when = whenLocal('2026-11-24', '10:00');
  const rows = bestPerFish(SPOTS.map((s, i) => spotCond(s, i, when, ctx)), when);
  expect(rows.length).toBe(SPECIES.length);
  rows.forEach((r) => expect(r.spot && r.spot.id).not.toBe(SPOTS[0].id));
});

const weekLive = (fn?: (s: number, h: number) => FixtureVals | null): Live =>
  liveFixture(Date.UTC(2026, 10, 23, 0), 24 * 9, (s, h) => (fn ? fn(s, h) || CALM : CALM));

test('week view: 7 days by every spot, worst hour per part of the day', () => {
  const days = weekData(live(weekLive((s) => (s === 2 ? unsafeFor(2) : null))), NOW);
  expect(days.length).toBe(7);
  days.forEach((d) => {
    expect(d.row.length).toBe(SPOTS.length);
    d.row.forEach((r) => expect(r.length).toBe(3));
    expect(d.row[2]).toEqual([3, 3, 3]);
  });
});

test('weekData memoises on live, warnings, local day and gps', () => {
  const L = weekLive(), ctx = live(L);
  const a = weekData(ctx, NOW);
  expect(weekData(live(L), NOW + 3600000)).toBe(a);
  expect(weekData(live(L, [redWarn()]), NOW)).not.toBe(a);
  expect(weekData(live(L), NOW + 86400000)).not.toBe(a);
  expect(weekData({ ...live(L), gps: { lat: 38.5, lon: -28.4 } }, NOW)).not.toBe(a);
  expect(weekData(live(weekLive()), NOW)).not.toBe(weekData(live(L), NOW));
});

/* ---------- New: each fish's best week ---------- */
test('fishWeek', () => {
  const w = fishWeek('sargo', live(weekLive()), NOW);
  expect(w.length).toBe(7);
  w.forEach((d) => {
    expect(d.best).not.toBe(null);
    expect((d.best as { level: number }).level).toBeLessThanOrEqual(2);
    const t = whenAt((d.best as { utc: number }).utc).t;
    expect(t >= 300 && t < 1380).toBe(true);
  });
  expect(w[0].date).toBe('2026-11-24');
  const bad = fishWeek('sargo', live(weekLive(), [{ ...redWarn(), endTime: '2026-12-02T00:00:00', startTime: '2026-11-23T00:00:00' }]), NOW);
  expect(bad.length).toBe(7);
  bad.forEach((d) => expect(d.best).toBe(null));
});

test('fishWeek skips Poor spots', () => {
  const { live: L, warnings } = fixtureLive('long');
  const ctx = live(L, warnings);
  expect(spotCond(SPOTS[0], 0, whenAt(Date.UTC(2026, 10, 24, 10)), ctx).rating?.level).toBe(3); /* the 14 s surge makes Madalena Unsafe now, not Poor */
  let seen = 0;
  SPECIES.forEach((sp) => fishWeek(sp.id, ctx, NOW).forEach((d) => {
    if (!d.best) return;
    seen++;
    expect(d.best.level).toBeLessThan(2);
  }));
  expect(seen).toBeGreaterThan(0);
  const rough = fixtureLive('rough');
  const days = fishWeek('sargo', live(rough.live, rough.warnings), NOW);
  expect(days.some((d) => d.covered && d.best === null)).toBe(true);
});

test('fishWeek skips the half hours of today that are over, but counts the one in progress', () => {
  const L = weekLive(), ctx = live(L);
  const morning = fishWeek('sargo', ctx, Date.UTC(2026, 10, 24, 1))[0].best;
  /* 17:10 UTC is 16:10 in the Azores: the half hour from 17:00 UTC is in progress. */
  const now = Date.UTC(2026, 10, 24, 17, 10), from = Date.UTC(2026, 10, 24, 17);
  const today = fishWeek('sargo', ctx, now)[0];
  expect(morning && morning.utc < from).toBe(true);
  /* The best over the cells from 17:00 UTC to the 23:00 local cut-off, worked out cell by cell. */
  let want: { utc: number; score: number } | null = null;
  const sargo = SPECIES.find(x => x.id === 'sargo')!;
  for (let utc = from; whenAt(utc).t < 1380 && whenAt(utc).d === 24; utc += 1800000) {
    const w = whenAt(utc);
    SPOTS.forEach((sp, i) => {
      const c = spotCond(sp, i, w, ctx);
      if (!c.raw || !c.rating || c.rating.level === 3) return;
      const sc = scoreFor(sargo, sp, ctxFor(w, c as RatedCond)).score;
      if (!want || sc > want.score) want = { utc, score: sc };
    });
  }
  expect(want).not.toBe(null);
  expect(today.best && { utc: today.best.utc, score: today.best.score }).toEqual(want);
  expect(today.best!.utc).toBeGreaterThanOrEqual(from);
  /* A half hour that ended exactly now is over. */
  const atEnd = fishWeek('sargo', ctx, from + 1800000)[0].best;
  expect(atEnd!.utc).toBeGreaterThanOrEqual(from + 1800000);
  /* Later days are whole. */
  expect(fishWeek('sargo', ctx, now)[1]).toEqual(fishWeek('sargo', ctx, Date.UTC(2026, 10, 24, 1))[1]);
});

test('fishWeek says whether the forecast covers each day', () => {
  const w = fishWeek('sargo', live(weekLive()), NOW);
  w.forEach(d => expect(d.covered).toBe(true));
  /* A forecast of only two days: the rest are not covered, and have no best time. */
  const short = liveFixture(Date.UTC(2026, 10, 23, 0), 72, () => FIXTURES.calm);
  const s = fishWeek('sargo', live(short), NOW);
  expect(s.map(d => d.covered)).toEqual([true, true, false, false, false, false, false]);
  s.slice(2).forEach(d => expect(d.best).toBe(null));
  /* All Unsafe is covered, with no best time. */
  const bad = fishWeek('sargo', live(weekLive(), [{ ...redWarn(), endTime: '2026-12-02T00:00:00', startTime: '2026-11-23T00:00:00' }]), NOW);
  bad.forEach(d => { expect(d.covered).toBe(true); expect(d.best).toBe(null); });
});

test('fishWeek marks today when none of its half hours are left', () => {
  const ctx = live(weekLive());
  /* 00:00 UTC on the 25th is 23:00 on the 24th in the Azores: the last half hour (22:30 local) has just ended. */
  const late = fishWeek('sargo', ctx, Date.UTC(2026, 10, 25, 0));
  expect(late[0].date).toBe('2026-11-24');
  expect(late[0].remaining).toBe(false);
  expect(late[0].best).toBe(null);
  late.slice(1).forEach(d => expect(d.remaining).toBe(true));
  /* At 22:45 local the 22:30 half hour is in progress. */
  const lastOne = fishWeek('sargo', ctx, Date.UTC(2026, 10, 24, 23, 45));
  expect(lastOne[0].remaining).toBe(true);
  expect(whenAt(lastOne[0].best!.utc).t).toBe(22 * 60 + 30);
  fishWeek('sargo', ctx, NOW).forEach(d => expect(d.remaining).toBe(true));
});

test('fishWeek perf', () => {
  const L = weekLive((s, h) => ({ ...CALM, wave: 0.2 + 0.01 * (h % 7) + s * 0.001 }));
  const t0 = performance.now();
  fishWeek('veja', live(L), NOW);
  const ms = performance.now() - t0;
  console.log('fishWeek ms', ms.toFixed(1));
  expect(ms).toBeLessThan(300);
});

/* ---------- Sea temperature wording ---------- */
test('sea line says normal', () => {
  const a = Math.round((19 - sstNormal(2026, 11, 24)) * 10) / 10;
  const want = Math.abs(a) < 1 ? 'about normal for the date' : (a > 0 ? 'warmer than normal' : 'cooler than normal');
  expect(anomText(a).indexOf(want)).toBeGreaterThanOrEqual(0);
  expect(anomText(null)).toBe('temperature unknown');
  expect(anomText(1.25)).toBe('1.3 °C warmer than normal');
  expect(signed(3)).toBe('+3'); expect(signed(-2)).toBe('−2'); expect(signed(0)).toBe('0');
});

test('leadConf boundaries and weekData conf', () => {
  const at = Date.UTC(2026, 10, 24, 9), H = 3600000;
  expect(leadConf(at + 48 * H, at)).toBe(0);
  expect(leadConf(at + 48 * H + 1, at)).toBe(1);
  expect(leadConf(at + 96 * H, at)).toBe(1);
  expect(leadConf(at + 96 * H + 1, at)).toBe(2);
  expect(leadConf(at + 500 * H, null)).toBe(0);
  const days = weekData(live(weekLive()), NOW);
  expect(days.map((d) => d.conf)).toEqual([0, 0, 1, 1, 2, 2, 2]);
  expect(weekData(live(weekLive(), [], 'manual'), NOW).every((d) => d.conf === 0)).toBe(true);
});

/* ---------- Task 9: one chosen fish is scored without its 'caught from the shore' part ---------- */
const HARB = SPOTS.findIndex((s) => s.type === 'harbour');
const relOf = (id: string, i: number, u: number, ctx: CondCtx): number => {
  const w = whenAt(u);
  return scoreFor(SPECIES.find((x) => x.id === id)!, SPOTS[i], ctxFor(w, spotCond(SPOTS[i], i, w, ctx) as RatedCond)).rel;
};
test('rare fish get windows', () => {
  /* Bogue peaks in November; the calm fixture is 24 November. */
  const tl = dayTimeline(SPOTS[HARB], HARB, 2026, 11, 24, 'bogue', live(calmLive()));
  expect(fishWindows(tl, 'bogue')!.top.length).toBeGreaterThan(0);
  /* Each at a named spot, with a window over a time it feeds: scorpionfish after dark and grouper at dawn on open rock
     at São Mateus, lizardfish in daylight in Madalena harbour. */
  ([['scorpionfish', 'saomateus', '21:00'], ['grouper', 'saomateus', '08:00'], ['lizardfish', 'madalena', '12:00']] as const).forEach(([id, spotId, at]) => {
    const i = SPOTS.findIndex((s) => s.id === spotId), tl = dayTimeline(SPOTS[i], i, 2026, 11, 24, id, live(calmLive()));
    const f = fishWindows(tl, id)!, k = tl.findIndex((c) => c.utc === whenLocal('2026-11-24', at).utc);
    expect(f.top.length, id).toBeGreaterThan(0);
    expect(f.top.some((r) => r.from <= k && k <= r.to), id + ' at ' + at).toBe(true);
  });
});
test('dayTimeline with rel false gives the shared score', () => {
  const ctx = live(calmLive());
  const tl = dayTimeline(SPOTS[HARB], HARB, 2026, 11, 24, 'bogue', ctx, null, false), bogue = SPECIES.find((x) => x.id === 'bogue')!;
  tl.forEach((c) => {
    const w = whenAt(c.utc);
    expect(c.score).toBe(scoreFor(bogue, SPOTS[HARB], ctxFor(w, spotCond(SPOTS[HARB], HARB, w, ctx) as RatedCond)).score);
  });
  expect(tl.some((c, n) => c.score !== dayTimeline(SPOTS[HARB], HARB, 2026, 11, 24, 'bogue', ctx)[n].score)).toBe(true);
});
test('timeline cells carry rel for the picked fish', () => {
  const ctx = live(calmLive());
  dayTimeline(SPOTS[HARB], HARB, 2026, 11, 24, 'bogue', ctx).forEach((c) => expect(c.score).toBe(relOf('bogue', HARB, c.utc, ctx)));
});
test('spot window with a fish uses rel, without one uses score', () => {
  const ctx = live(calmLive());
  const one = rankSpots(T12, 3, 'bogue', ctx).find((x) => x.i === HARB)!;
  expect(one.score).toBe(Math.max(...[0, 1, 2, 3, 4, 5].map((k) => relOf('bogue', HARB, T12 + k * 1800000, ctx))));
  const all = rankSpots(T12, 3, '', ctx).find((x) => x.i === HARB)!;
  const w = whenAt(all.at!);
  expect(all.score).toBe(scoreFor(all.sp!, SPOTS[HARB], ctxFor(w, spotCond(SPOTS[HARB], HARB, w, ctx) as RatedCond)).score);
});
test('fishWeek uses rel', () => {
  const ctx = live(weekLive()), day = fishWeek('bogue', ctx, NOW)[1];
  expect(day.best!.score).toBe(relOf('bogue', SPOTS.indexOf(day.best!.spot), day.best!.utc, ctx));
  expect(day.best!.score).toBeGreaterThanOrEqual(70);
});
test('summary with a picked fish reports rel; without, the top fish by score', () => {
  const ctx = live(calmLive()), when = whenLocal('2026-11-24', '12:00'), conds = SPOTS.map((s, i) => spotCond(s, i, when, ctx));
  const sm = summary(when, conds, ctx, { followNow: false, fish: 'bogue', spot: 0 });
  if (sm.kind !== 'best') throw new Error('expected best');
  expect(sm.top.score).toBe(relOf('bogue', sm.i, when.utc, ctx));
  const sm0 = summary(when, conds, ctx, { followNow: false, fish: '', spot: 0 });
  if (sm0.kind !== 'best') throw new Error('expected best');
  expect(sm0.top.score).toBe(scoreFor(sm0.top.sp, sm0.spot, ctxFor(when, conds[sm0.i] as RatedCond)).score);
});
test('bestPerFish keeps score', () => {
  const ctx = live(calmLive()), when = whenLocal('2026-11-24', '12:00'), conds = SPOTS.map((s, i) => spotCond(s, i, when, ctx));
  bestPerFish(conds, when).forEach((b) => {
    if (b.i === null) return;
    expect(b.score, b.sp.id).toBe(scoreFor(b.sp, SPOTS[b.i], ctxFor(when, conds[b.i] as RatedCond)).score);
  });
});

test('topMean is the mean of the three largest scores', () => {
  expect(topMean([90, 10, 5, 1])).toBe(35);
  expect(topMean([80, 70, 60])).toBe(70);
  expect(topMean([50, 30])).toBe(40);
  expect(topMean([])).toBe(0);
});

test('with no fish picked, a spot with three good fish beats one with a single star', () => {
  const A = { lv: 0, key: topMean([90, 10, 10]), i: 0 }, B = { lv: 0, key: topMean([80, 70, 60]), i: 1 };
  expect(compareSpots(A, B, 0)).toBeGreaterThan(0);
  expect([A, B].sort((x, y) => compareSpots(x, y, 0))[0].i).toBe(1);
  expect(compareSpots({ ...A, lv: 0 }, { ...B, lv: 1 }, 1)).toBeLessThan(0);
  expect(compareSpots({ lv: 0, key: 5, i: 0 }, { lv: 0, key: 5, i: 1 }, 1)).toBeGreaterThan(0);
});
