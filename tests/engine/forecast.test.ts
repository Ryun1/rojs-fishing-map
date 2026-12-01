import { expect, test } from 'vitest';
import golden from '../golden/forecast.json';
import { SPECIES, SPOTS } from '../../src/engine/data';
import { spotCond } from '../../src/engine/conditions';
import type { CondCtx, Live, ManualValues, RatedCond, Warning } from '../../src/engine/conditions';
import { anomText, ctxFor, scoreFor, signed, sstNormal } from '../../src/engine/species';
import { bestPerFish, dayTimeline, fishWeek, fishWindows, nextStretch, rankSpots, stretches, summary, weekData } from '../../src/engine/forecast';
import { bestTimes, bestTimesParts, summaryParts } from '../../src/engine/text';
import { whenAt, whenLocal } from '../../src/engine/time';
import { expectGoldenEqual } from './golden';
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
/* The new app changed exactly two phrases of the legacy summary on purpose, because the panels they pointed at left
   Home (Task 11 fix round). The legacy golden strings are mapped through these, and nothing else. */
const COPY: [string, string][] = [
  ['Look at This week below for a better day.', 'Look at the Week tab for a better day.'],
  ['are still shown below.', 'are still shown for each spot.'],
];
const newCopy = (s: string): string => COPY.reduce((t, [a, b]) => t.split(a).join(b), s);
const T12 = Date.UTC(2026, 10, 24, 12);
const live = (l: Live | null, warnings: Warning[] = [], source: 'live' | 'manual' = 'live', manual: ManualValues | null = null): CondCtx =>
  ({ source, live: l, manual, warnings, gps: null });
const condsAt = (u: number, ctx: CondCtx) => SPOTS.map((s, i) => spotCond(s, i, whenAt(u), ctx));

/* ---------- Golden equality ---------- */
test('golden rankSpots, dayTimeline and nextStretch', () => {
  for (const name of FIXTURE_NAMES) {
    const { live: L, warnings } = fixtureLive(name), ctx = live(L, warnings), g = GF[name];
    for (const u of TIMES) for (const len of [1, 3, 6]) for (const fish of ['', 'sargo', 'veja']) {
      const key = iso(u) + '|' + len + '|' + fish;
      const got = rankSpots(u, len, fish, ctx).map((r) => ({ ...r, spot: r.spot.id, sp: r.sp ? r.sp.id : null }));
      expectGoldenEqual(got, g.rankSpots[key], name + ' rankSpots ' + key);
    }
    SPOTS.forEach((s, i) => {
      for (const fish of ['', 'barracuda']) {
        const key = '2026-11-24|' + s.id + '|' + fish;
        expectGoldenEqual(dayTimeline(s, i, 2026, 11, 24, fish, ctx), g.dayTimeline[key], name + ' dayTimeline ' + key);
      }
      for (const u of TIMES) expect(nextStretch(s, i, whenAt(u), ctx), name + ' nextStretch').toBe(g.nextStretch[iso(u) + '|' + s.id]);
    });
  }
});

test('golden weekData', () => {
  for (const name of FIXTURE_NAMES) {
    const { live: L, warnings } = fixtureLive(name);
    expectGoldenEqual(weekData(live(L, warnings), NOW), GF[name].weekData, name + ' weekData');
  }
});

/* The 9-day fixture behind weekData7 and nextStretch7: mid and mid_warn get rougher by 0.15 m a day. */
function live9(name: string): Live {
  const v = name === 'mid_warn' ? FIXTURES.mid : FIXTURES[name];
  const rough = name === 'mid' || name === 'mid_warn';
  return liveFixture(Date.UTC(2026, 10, 23, 0), 216, (_s, h): FixtureVals => (rough ? { ...v, wave: 0.4 + 0.15 * Math.floor(h / 24) } : v));
}

test('golden weekData7 and nextStretch7', () => {
  const u = Date.UTC(2026, 10, 27, 10);
  for (const name of FIXTURE_NAMES) {
    const ctx = live(live9(name), name === 'mid_warn' ? WARN : []);
    expectGoldenEqual(weekData(ctx, NOW), GF[name].weekData7, name + ' weekData7');
    SPOTS.forEach((s, i) => expect(nextStretch(s, i, whenAt(u), ctx), name + ' ' + s.id).toBe(GF[name].nextStretch7[iso(u) + '|' + s.id]));
  }
});

test('golden summary and best-times text', () => {
  let n = 0;
  for (const name of FIXTURE_NAMES) {
    const { live: L, warnings } = fixtureLive(name), ctx = live(L, warnings), g = GF[name];
    for (const u of TIMES) {
      const when = whenAt(u), conds = condsAt(u, ctx);
      SPOTS.forEach((s, i) => {
        for (const fish of ['', 'sargo']) {
          const key = iso(u) + '|' + s.id + '|' + fish;
          const sm = summary(when, conds, ctx, { followNow: false, fish, spot: i });
          expect(text(summaryParts(sm, when, { followNow: false, manual: false, loading: false, live: true })), name + ' summary ' + key).toBe(newCopy(g.summary[key]));
          const bt = bestTimes(when, s, i, fish, ctx, 3, NOW);
          expect(text(bestTimesParts(bt)), name + ' besttimes ' + key).toBe(g.besttimes[key]);
          n++;
        }
      });
    }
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

test('ranks by fishability then score', () => {
  const ctx = live(calmLive((s) => (s === 2 ? unsafeFor(2) : s === 0 ? { wave: 0.2, waveDir: 315, per: 8, wind: 45, windDir: 90, gust: 55, sst: 19 } : null)));
  const r = rankSpots(T12, 3, '', ctx);
  expect(r.length).toBe(SPOTS.length);
  const last = r[r.length - 1];
  expect(last.spot.id).toBe(SPOTS[2].id); expect(last.level).toBe(3); expect(last.score).toBe(null);
  expect(r.filter((x) => x.spot.id === SPOTS[0].id)[0].level).toBe(2);
  expect(r[0].level === 0 && r[1].level === 0 && r[2].level === 0).toBe(true);
  expect((r[0].score as number) >= (r[1].score as number) && (r[1].score as number) >= (r[2].score as number)).toBe(true);
});

test('worst half hour wins', () => {
  const r = rankSpots(T12, 3, '', live(calmLive((s, h) => (s === 1 && h === 13 ? unsafeFor(1) : null))));
  const e = r.filter((x) => x.i === 1)[0];
  expect(e.level).toBe(3);
  expect(e.at !== Date.UTC(2026, 10, 24, 12, 30) && e.at !== Date.UTC(2026, 10, 24, 13)).toBe(true);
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
