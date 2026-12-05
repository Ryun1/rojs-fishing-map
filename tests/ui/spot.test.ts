import { expect, test } from 'vitest';
import { SPECIES, SPOTS } from '../../src/engine/data';
import { spotCond, type CondCtx, type ManualValues, type Warning } from '../../src/engine/conditions';
import { rankAt, sstNormal } from '../../src/engine/species';
import { whenAt } from '../../src/engine/time';
import { moonInfo } from '../../src/engine/sky';
import { FIXTURES, liveFixture } from '../engine/fixtures';
import { rankSpots, spotWindow } from '../../src/engine/forecast';
import { breakdownNote, condTiles, FISH_CUT, fishNote, fishShown, forecastEnd, limitsLines, mapsUrl, notRated, placeLine, sourceLine, spotAnswer } from '../../src/ui/spot';

const live = liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.mid);
const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };
const MAD = SPOTS[0];
/* 12:00 UTC is 11:00 in the Azores in November. */
const when = whenAt(Date.UTC(2026, 10, 24, 12));
const c = spotCond(MAD, 0, when, ctx);

test('header: place line and the Maps link as legacy detailHtml builds them', () => {
  expect(placeLine(MAD)).toBe('west coast, Faial channel · faces NW');
  expect(mapsUrl(MAD)).toBe('https://www.google.com/maps/search/?api=1&query=38.53622,-28.53302');
});

test('conditions tiles carry the legacy condition lines', () => {
  const t = condTiles(MAD, c, when, null);
  expect(t.map(x => x.k)).toEqual(['Waves here', 'Wind', 'Swell', 'Tide', 'Sea', 'Light']);
  const by = Object.fromEntries(t.map(x => [x.k, x.v + ' ' + x.s]));
  expect(by['Waves here']).toBe('about 0.9 m at the spot (partly sheltered from this swell)');
  expect(by.Wind).toBe('Force 5 from SW fresh breeze, cross-shore, gusts force 6 · 30–45 km/h');
  expect(by.Swell).toBe('1.0 m from NW 9 s');
  expect(by.Tide).toMatch(/^(Rising|Falling|Slack high|Slack low) about \d\.\d m\./);
  /* 19 °C against a normal of 18.7 °C. */
  expect(by.Sea).toBe('19.0 °C about normal for the date');
  /* The moon phase, as legacy #sunline showed it (planning only). 24 Nov 2026 is a full moon. */
  expect(by.Light).toMatch(/^Daylight sunrise \d\d:\d\d, sunset \d\d:\d\d · Full moon, \d+% lit, (spring|neap|mid-range) tides/);
  expect(by.Light.endsWith(moonInfo(2026, 11, 24))).toBe(true);
});

test('tide set by hand is said, with the legacy option text', () => {
  const t = condTiles(MAD, c, when, 'high').filter(x => x.k === 'Tide')[0];
  expect(t.s).toMatch(/ \(You set the tide to slack high by hand\.\)$/);
});

test('sea temperature: warmer than normal, and unknown', () => {
  const man = (sst: number | null): ManualValues => ({ sst, waveH: 0.5, waveDir: 315, wavePer: 8, windF: 2, windDir: 90 });
  const mctx = (sst: number | null): CondCtx => ({ ...ctx, source: 'manual', live: null, manual: man(sst) });
  const warm = sstNormal(2026, 11, 24) + 1.5;
  const sea = (sst: number | null) => condTiles(MAD, spotCond(MAD, 0, when, mctx(sst)), when, null).filter(x => x.k === 'Sea')[0];
  expect(sea(warm).s).toBe('1.5 °C warmer than normal');
  expect(sea(null).s).toBe('temperature unknown');
});

test('with no forecast only the tide and light show, and the not-rated line names the forecast end', () => {
  const none = spotCond(MAD, 0, whenAt(Date.UTC(2027, 0, 5, 12)), ctx);
  expect(condTiles(MAD, none, when, null).map(x => x.k)).toEqual(['Tide', 'Light']);
  expect(forecastEnd(live)).toBe('Wed 25 Nov, 22:00');
  expect(notRated('Wed 25 Nov, 22:00')).toBe('No forecast for this time, so this spot is not rated. The forecast runs to Wed 25 Nov, 22:00.');
  expect(notRated(null)).toBe('No forecast for this time, so this spot is not rated.');
});

test('source line', () => {
  expect(sourceLine(c, when)).toBe('Forecast for Tue 24 Nov, 11:00. The rating describes the forecast, not the rocks on the day.');
});

test('limits used here', () => {
  expect(limitsLines(MAD)).toEqual([
    'Unsafe: waves 2 m, wind force 7, gusts force 8.',
    'Poor: waves 1.2 m, wind force 6 (5 onshore), gusts force 7.',
    'Fair: waves 0.7 m, wind force 5 (4 onshore), gusts force 6.',
    'After dark every wave limit is 0.3 m lower, and for long swell the 0.3 m is scaled up by the same period factor as the height.',
    'Swell longer than 9 s counts as higher: wave height is multiplied by period / 9, up to 1.8 times.',
  ]);
});

test('breakdown footnote is legacy factorsHtml', () => {
  const rows = rankAt(MAD, c, when);
  const veja = rows.filter(x => x.sp.id === 'veja')[0];
  expect(breakdownNote(veja.r, 11)).toMatch(/^The score is these multiplied together, so one weak part pulls it down\. Conditions: sea about normal for the date \([-+−]?\d+, estimated\); swell [-+−]?\d+ and tide [-+−]?\d+ \(angler lore\)\.$/);
  const none = rankAt(MAD, spotCond(MAD, 0, whenAt(Date.UTC(2027, 0, 5, 12)), ctx), when)[0];
  expect(breakdownNote(none.r, 11)).toBe('Without a forecast only how often it is caught from the shore and the season count, for November.');
  const rough = liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.rough);
  const uc = spotCond(MAD, 0, when, { ...ctx, live: rough });
  expect(breakdownNote(rankAt(MAD, uc, when)[0].r, 11)).toMatch(/ Capped at 15 because the spot is Unsafe\.$/);
  expect(fishNote(MAD, uc)).toEqual({ unsafe: true, text: 'Madalena is rated Unsafe at this time, so species scores are capped.' });
  expect(fishNote(MAD, c)).toBeNull();
  expect(rows.length).toBe(SPECIES.length);
});

test('spotAnswer: the window level (as Home ranks it) and the best time, with the mid, rough and no-forecast contexts', () => {
  const at = Date.UTC(2026, 10, 24, 12), w = whenAt(at);
  const mad = rankSpots(at, 3, '', ctx).find((x) => x.spot.id === 'madalena')!;
  const a = spotAnswer(MAD, 0, w, 3, ctx, null, at);
  expect(a.level).toBe(mad.level);
  expect(a.line.startsWith('Fishable · ')).toBe(true);
  expect(a.why).toBeNull();
  const rctx = { ...ctx, live: liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.rough) };
  const r = spotAnswer(MAD, 0, w, 3, rctx, null, at);
  expect(r.level).toBe(3);
  expect(r.line).toMatch(/^Unsafe( for the rest of the day| · fishable from \d\d:\d\d)$/);
  /* The window's worst reason, as Home's unsafe card gives it. */
  expect(r.why).toBe(spotWindow(MAD, 0, at, 3, '', rctx, null).worstWhy);
  expect(r.why).toMatch(/\S/);
  expect(spotAnswer(MAD, 0, w, 3, { ...ctx, live: null }, null, at)).toEqual({ level: null, line: 'No forecast for this time', why: null });
});

test('spotAnswer: a Poor window says Poor, not Fishable', () => {
  /* A yellow wind warning makes every spot no better than Poor. */
  const at = Date.UTC(2026, 10, 24, 12);
  const warnings: Warning[] = [{ awarenessLevelID: 'yellow', awarenessTypeName: 'Vento', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: '2026-11-26T00:00:00' }];
  const p = spotAnswer(MAD, 0, whenAt(at), 3, { ...ctx, warnings }, null, at);
  expect(p.level).toBe(2);
  expect(p.line).toMatch(/^Poor( · |$)/);
});

test('spotAnswer: an Unsafe window with no fishable cell left says Unsafe for the rest of the day', () => {
  const at = Date.UTC(2026, 10, 24, 12);
  const rctx = { ...ctx, live: liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.rough) };
  const r = spotAnswer(MAD, 0, whenAt(at), 3, rctx, null, at);
  expect(r.line).toBe('Unsafe for the rest of the day');
});

test('spotAnswer: a window across midnight reads its fishable run on past midnight, as Home does', () => {
  /* Calm to 01:00 UTC on 25 Nov (00:00 Azores), rough after: the 22:00–02:00 local window is fishable until 00:30. */
  const live2 = liveFixture(Date.UTC(2026, 10, 24, 0), 48, (_s, h) => (h < 26 ? FIXTURES.calm : FIXTURES.rough));
  const at = Date.UTC(2026, 10, 24, 23);
  const a = spotAnswer(MAD, 0, whenAt(at), 4, { ...ctx, live: live2 }, null, at);
  expect(a.level).toBe(3);
  expect(a.line).toBe('Unsafe · fishable until 00:30');
});

/* The likely-fish list: by default the fish scoring 45 or more (Possible or better), never fewer than the top three,
   and any fish whose breakdown is open. */
const fl = (...scores: number[]) => scores.map((score, k) => ({ sp: { id: 'f' + k }, r: { score } }));
const ids = (xs: { sp: { id: string } }[]) => xs.map(x => x.sp.id);

test('fishShown: several fish at 45 or more show, and no others', () => {
  expect(FISH_CUT).toBe(45);
  expect(ids(fishShown(fl(90, 72, 60, 45, 44, 20, 5), {}))).toEqual(['f0', 'f1', 'f2', 'f3']);
});

test('fishShown: fewer than three at 45 or more still shows the top three', () => {
  expect(ids(fishShown(fl(80, 44.9, 30, 10, 2), {}))).toEqual(['f0', 'f1', 'f2']);
});

test('fishShown: none at 45 or more shows the top three', () => {
  expect(ids(fishShown(fl(40, 30, 20, 10), {}))).toEqual(['f0', 'f1', 'f2']);
  expect(ids(fishShown(fl(40, 30), {}))).toEqual(['f0', 'f1']);
  expect(fishShown([], {})).toEqual([]);
});

test('fishShown: a fish with its breakdown open shows below the cut, in its place', () => {
  expect(ids(fishShown(fl(90, 72, 60, 50, 30, 20, 5), { f5: true, f4: false }))).toEqual(['f0', 'f1', 'f2', 'f3', 'f5']);
});

test('fishShown: the rule on a real ranking, with and without a forecast', () => {
  const ranked = rankAt(MAD, c, when);
  const shown = fishShown(ranked, {});
  expect(shown.length).toBeGreaterThanOrEqual(3);
  expect(shown.length).toBeLessThan(SPECIES.length);
  expect(shown).toEqual(ranked.filter((x, k) => k < 3 || x.r.score >= 45));
  const later = whenAt(Date.UTC(2027, 0, 5, 12));
  const seasonOnly = rankAt(MAD, spotCond(MAD, 0, later, ctx), later);
  expect(fishShown(seasonOnly, {})).toEqual(seasonOnly.filter((x, k) => k < 3 || x.r.score >= 45));
});
