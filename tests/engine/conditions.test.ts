import { expect, test } from 'vitest';
import golden from '../golden/cond.json';
import { activeWarnings, condSummary, warnUtc, rawFor, spotCond } from '../../src/engine/conditions';
import type { CondCtx, ManualValues, RatedCond } from '../../src/engine/conditions';
import { SPOTS } from '../../src/engine/data';
import { dayTimeline } from '../../src/engine/forecast';
import { bftKmh, exposure } from '../../src/engine/geo';
import { sunTimes } from '../../src/engine/sky';
import { whenAt } from '../../src/engine/time';
import { expectGoldenEqual } from './golden';
import { buildCondGolden } from './golden-build';
import { FIXTURE_NAMES, TIMES, fixtureLive, liveFixture, WARN } from './fixtures';

const G = golden as unknown as Record<string, Record<string, unknown>>;

test('every golden cond case matches spotCond', () => {
  const built = buildCondGolden();
  let n = 0;
  for (const name of FIXTURE_NAMES) {
    for (const key of Object.keys(G[name])) { expectGoldenEqual(built[name][key], G[name][key], name + ' ' + key); n++; }
    expect(Object.keys(built[name]).length, name).toBe(TIMES.length * SPOTS.length);
  }
  expect(n).toBe(FIXTURE_NAMES.length * TIMES.length * SPOTS.length);
});

const when = whenAt(Date.UTC(2026, 10, 24, 10));
const liveCtx = (over: Partial<CondCtx> = {}): CondCtx => ({ source: 'live', live: fixtureLive('calm').live, manual: null, warnings: [], gps: null, ...over });

test('manual mode', () => {
  const manual: ManualValues = { sst: 19, waveH: 1.8, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 };
  const r = rawFor(SPOTS[0], 0, when.utc, liveCtx({ source: 'manual', manual }));
  expect(r?.src).toBe('manual');
  expect(r?.wind).toBe(bftKmh(4));
  expect(r?.gust).toBe(bftKmh(5));
});

test('manual with no sea temperature still rates', () => {
  const manual: ManualValues = { sst: null, waveH: 0.5, waveDir: 315, wavePer: null, windF: 3, windDir: 90 };
  const c = spotCond(SPOTS[0], 0, when, liveCtx({ source: 'manual', manual }));
  expect(c.raw?.sst).toBeNull();
  expect(c.rating).not.toBeNull();
});

test('no forecast', () => {
  const c = spotCond(SPOTS[0], 0, when, liveCtx({ live: null }));
  expect(c.rating).toBeNull();
  expect(c.raw).toBeNull();
  expect(c.tide).not.toBeNull();
  expect(c.sun.rise).toBeGreaterThan(0);
});

test('red sea warning makes every spot Unsafe', () => {
  const red = [{ ...WARN[0], awarenessLevelID: 'red' }];
  const ctx = liveCtx({ warnings: red });
  expect(activeWarnings(red, when)).toHaveLength(1);
  SPOTS.forEach((sp, i) => expect(spotCond(sp, i, when, ctx).rating?.level).toBe(3));
});

test('gps far away does not move phases', () => {
  const gps = { lat: 51.5, lon: -0.1 };
  const far = spotCond(SPOTS[0], 0, when, liveCtx({ gps })), none = spotCond(SPOTS[0], 0, when, liveCtx());
  expect(far.sun).toEqual(none.sun);
  expect(far.phase).toBe(none.phase);
  expect(far.sun).toEqual(sunTimes(when.y, when.month, when.d, SPOTS[0].lat, SPOTS[0].lon));
});

test('noTide skips the tide; condSummary reads', () => {
  const c = spotCond(SPOTS[0], 0, when, liveCtx(), { noTide: true });
  expect(c.tide).toBeNull();
  expect(condSummary(c as RatedCond)).toMatch(/m here · Wind F\d+ \w+.* · Sea /);
});

test('outside the loaded hours there is no forecast', () => {
  const live = liveFixture(Date.UTC(2026, 10, 24, 0), 2, () => ({ wave: 1, waveDir: 0, per: 8, wind: 8, windDir: 90, gust: 12, sst: 19 }));
  expect(rawFor(SPOTS[0], 0, Date.UTC(2026, 10, 25), liveCtx({ live }))).toBeNull();
});

/* Live data for one spot where every hour has the given sea state. */
function seaCtx(idx: number, v: { total: number; sw: number; swDir: number; swPer: number; s2?: [number, number, number]; ww?: number; dir?: number | null; per?: number }): CondCtx {
  const live = fixtureLive('calm').live;
  const m = live.m[idx];
  if (v.s2) { m.secondary_swell_wave_height = []; m.secondary_swell_wave_direction = []; m.secondary_swell_wave_period = []; }
  for (let h = 0; h < m.time.length; h++) {
    m.wave_height[h] = v.total; m.swell_wave_height[h] = v.sw; m.swell_wave_direction[h] = v.swDir; m.swell_wave_period[h] = v.swPer;
    m.wind_wave_height[h] = v.ww ?? 0; m.wind_wave_direction[h] = 228;
    if (v.dir !== undefined) m.wave_direction[h] = v.dir;
    if (v.per !== undefined) m.wave_period[h] = v.per;
    if (v.s2) {
      m.secondary_swell_wave_height![h] = v.s2[0]; m.secondary_swell_wave_direction![h] = v.s2[1]; m.secondary_swell_wave_period![h] = v.s2[2];
    }
  }
  return { source: 'live', live, manual: null, warnings: [], gps: null };
}
const LAJES = SPOTS.findIndex(s => s.id === 'lajes');

test('secondary swell into an open sector raises eff', () => {
  const sp = SPOTS[LAJES];
  const c = spotCond(sp, LAJES, when, seaCtx(LAJES, { total: 1.2, sw: 1.08, swDir: 276, swPer: 6, s2: [0.44, 228, 11], dir: 270, per: 8 })) as RatedCond;
  const f1 = exposure(sp, 276, false), f2 = exposure(sp, 228, false), fr = exposure(sp, 270, false, 8);
  const want = Math.sqrt((1.08 * f1) ** 2 + (0.44 * f2) ** 2 + (1.44 - 1.1664 - 0.1936) * fr * fr);
  expect(c.eff).toBeCloseTo(want, 9);
  /* Lajes is open 175 to 275: 276 degrees is 1 degree outside (exposure 44/45), 228 is dead centre. The primary still leads. */
  expect(f2).toBe(1);
  expect(f1).toBeCloseTo(44 / 45, 12);
});

test('a rated cond carries surge and surgePer but no leading period', () => {
  const sp = SPOTS[LAJES];
  const c = spotCond(sp, LAJES, when, seaCtx(LAJES, { total: 1.1, sw: 1.0, swDir: 90, swPer: 6, s2: [0.5, 228, 11] })) as RatedCond;
  expect('effPer' in c).toBe(false);
  expect(c.surge).toBeGreaterThanOrEqual(1);
  expect('surgePer' in c).toBe(true);
});

test('the residual never goes negative when the parts exceed the total', () => {
  const sp = SPOTS[LAJES];
  const c = spotCond(sp, LAJES, when, seaCtx(LAJES, { total: 1.0, sw: 1.0, swDir: 228, swPer: 8, s2: [0.5, 228, 11] })) as RatedCond;
  expect(c.eff ** 2).toBeCloseTo(1.0 + 0.25, 12);
});

test('unexplained energy counts at 0.6 when the mean wave direction is missing', () => {
  const sp = SPOTS[LAJES];
  const c = spotCond(sp, LAJES, when, seaCtx(LAJES, { total: 1.5, sw: 1.0, swDir: 276, swPer: 8, dir: null })) as RatedCond;
  const fs = exposure(sp, 276, false);
  expect(c.eff ** 2).toBeCloseTo((1.0 * fs) ** 2 + (1.5 ** 2 - 1.0 ** 2) * 0.36, 9);
});

/* The model's swell parts can leave a large share of the energy unexplained (MFWAM at Calheta on 2026-12-01: total
   2.24 m against 1.76 m from the parts). It comes from the mean wave direction, not from everywhere. */
test('unexplained energy follows the mean wave direction', () => {
  const sp = SPOTS[LAJES];
  const behind = spotCond(sp, LAJES, when, seaCtx(LAJES, { total: 1.5, sw: 1.0, swDir: 276, swPer: 8, dir: 60, per: 8 })) as RatedCond;
  const open = spotCond(sp, LAJES, when, seaCtx(LAJES, { total: 1.5, sw: 1.0, swDir: 276, swPer: 8, dir: 228, per: 8 })) as RatedCond;
  const fs = exposure(sp, 276, false);
  expect(exposure(sp, 60, false, 8)).toBe(0.15);
  expect(behind.eff ** 2).toBeCloseTo((1.0 * fs) ** 2 + 1.25 * 0.15 ** 2, 9);
  expect(open.eff ** 2).toBeCloseTo((1.0 * fs) ** 2 + 1.25, 9);
});

test('a long swell from a sheltered side still surges under a bigger wind sea', () => {
  const sp = SPOTS[LAJES];
  const c = spotCond(sp, LAJES, when, seaCtx(LAJES, { total: 2.05, sw: 1.5, swDir: 90, swPer: 14, ww: 1.4 })) as RatedCond;
  expect(c.surge).toBeGreaterThan(1);
  expect(c.surgePer).toBe(14);
});

test('old saved forecast without secondary swell still rates', () => {
  const sp = SPOTS[LAJES];
  const ctx = seaCtx(LAJES, { total: 1.2, sw: 1.2, swDir: 276, swPer: 7 });
  const m = ctx.live!.m[LAJES] as unknown as Record<string, unknown>;
  delete m.secondary_swell_wave_height; delete m.secondary_swell_wave_direction; delete m.secondary_swell_wave_period;
  const c = spotCond(sp, LAJES, when, ctx) as RatedCond;
  expect(c.rating).not.toBeNull();
  expect(c.raw?.swell2H).toBeNull();
  expect(c.eff).toBeCloseTo(1.2 * exposure(sp, 276, false), 9);
});

test('warning window is compared in UTC', () => {
  for (const [start, end] of [['2026-11-24T10:00:00', '2026-11-24T20:00:00'], ['2026-07-24T10:00:00', '2026-07-24T20:00:00']]) {
    const w = [{ ...WARN[0], startTime: start, endTime: end }];
    const t = warnUtc(start);
    expect(t).toBe(Date.parse(start + 'Z'));
    expect(activeWarnings(w, whenAt(t))).toHaveLength(1);
    expect(activeWarnings(w, whenAt(t - 60000))).toHaveLength(0);
    expect(activeWarnings(w, whenAt(warnUtc(end) - 60000))).toHaveLength(1);
    expect(activeWarnings(w, whenAt(warnUtc(end)))).toHaveLength(0);
  }
});

test('thunderstorm warning', () => {
  const yellow = [{ ...WARN[0], awarenessTypeName: 'Trovoada', awarenessLevelID: 'yellow' }];
  const orange = [{ ...yellow[0], awarenessLevelID: 'orange' }];
  expect(activeWarnings(yellow, when)).toHaveLength(1);
  const y = spotCond(SPOTS[0], 0, when, liveCtx({ warnings: yellow })).rating!;
  expect(y.level).toBeGreaterThanOrEqual(2);
  expect(y.why.join(' ')).toMatch(/thunderstorm/);
  expect(spotCond(SPOTS[0], 0, when, liveCtx({ warnings: orange })).rating!.level).toBe(3);
});

test('warning time forms and malformed warnings', () => {
  const t = Date.UTC(2026, 10, 24, 10);
  expect(warnUtc('2026-11-24T10:00')).toBe(t);
  expect(warnUtc('2026-11-24T10:00:00')).toBe(t);
  expect(warnUtc('2026-11-24T10:00:00Z')).toBe(t);
  expect(warnUtc('2026-11-24T11:00:00+01:00')).toBe(t);
  expect(warnUtc('')).toBeNaN();
  const base = { ...WARN[0], startTime: '2026-11-24T09:00:00', endTime: '2026-11-24T11:00:00' };
  const on = (w: object) => activeWarnings([{ ...base, ...w }], whenAt(t)).length;
  expect(on({ startTime: '2026-11-24T09:00:00Z', endTime: '2026-11-24T12:00:00+01:00' })).toBe(1);
  expect(on({ endTime: '2026-11-24T10:00:00Z' })).toBe(0);
  expect(on({ endTime: undefined })).toBe(1);
  expect(on({ endTime: '' })).toBe(1);
  expect(on({ startTime: undefined })).toBe(1);
  expect(on({ startTime: 'garbage' })).toBe(1);
});

/* Hourly series from 10:00Z on 2026-11-24 with wave 1, 2, 3 m and wind 10, 20, 30 km/h, directions 350, 10, 30. */
const ramp = (over: (l: ReturnType<typeof liveFixture>) => void = () => {}): CondCtx => {
  const live = liveFixture(Date.UTC(2026, 10, 24, 10), 3, (_s, h) => ({ wave: 1 + h, waveDir: [350, 10, 30][h], per: 8 + h, wind: 10 + 10 * h, windDir: [350, 10, 30][h], gust: 20 + 10 * h, sst: 18 + h }));
  over(live);
  return { source: 'live', live, manual: null, warnings: [], gps: null };
};
const T10 = Date.UTC(2026, 10, 24, 10), HOUR = 3600e3;

test('half hour is the mean of its hours', () => {
  const r = rawFor(SPOTS[0], 0, T10 + HOUR / 2, ramp())!;
  expect(r.waveH).toBeCloseTo(1.5);
  expect(r.wavePer).toBeCloseTo(8.5);
  expect(r.sst).toBeCloseTo(18.5);
  expect(r.wind).toBeCloseTo(15);
  expect(r.gust).toBeCloseTo(25);
  expect(r.waveDir).toBeCloseTo(0);
  expect(r.windDir).toBeCloseTo(0);
  expect(r.swell2H).toBeNull();
});

test('secondary swell is interpolated when present', () => {
  const ctx = ramp((l) => { l.m[0].secondary_swell_wave_height = [0.2, 0.4, 0.6]; });
  expect(rawFor(SPOTS[0], 0, T10 + HOUR / 2, ctx)!.swell2H).toBeCloseTo(0.3);
});

test('edges of the forecast', () => {
  const ctx = ramp();
  expect(rawFor(SPOTS[0], 0, T10 - HOUR / 2, ctx)).toBeNull();
  const last = rawFor(SPOTS[0], 0, T10 + 2 * HOUR, ctx)!;
  expect(last.waveH).toBe(3);
  expect(last.wind).toBe(30);
  expect(rawFor(SPOTS[0], 0, T10 + 2.5 * HOUR, ctx)).toBeNull();
  for (const t of [T10, T10 + HOUR / 4, T10 + 2 * HOUR]) {
    const r = rawFor(SPOTS[0], 0, t, ctx)!;
    for (const v of Object.values(r)) if (typeof v === 'number') expect(Number.isNaN(v)).toBe(false);
  }
});

test('null on one side uses the nearer hour', () => {
  const ctx = ramp((l) => { l.m[0].wave_direction[1] = null; });
  expect(rawFor(SPOTS[0], 0, T10 + 0.25 * HOUR, ctx)!.waveDir).toBe(350);
  expect(rawFor(SPOTS[0], 0, T10 + 0.75 * HOUR, ctx)).not.toBeNull();
  expect(rawFor(SPOTS[0], 0, T10 + 0.75 * HOUR, ctx)!.waveDir).toBeNull();
});

test('wave height null on the nearer side gives no raw', () => {
  const ctx = ramp((l) => { l.m[0].wave_height[1] = null; });
  expect(rawFor(SPOTS[0], 0, T10 + 0.75 * HOUR, ctx)).toBeNull();
  expect(rawFor(SPOTS[0], 0, T10 + 0.25 * HOUR, ctx)!.waveH).toBe(1);
});

test('clock-change day keeps 50 cells', () => {
  const live = liveFixture(Date.UTC(2026, 9, 24, 12), 72, () => ({ wave: 1, waveDir: 315, per: 9, wind: 10, windDir: 270, gust: 15, sst: 20 }));
  const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };
  const tl = dayTimeline(SPOTS[0], 0, 2026, 10, 25, '', ctx);
  expect(tl.length).toBe(50);
  expect(tl.every((c) => c.level !== null)).toBe(true);
});
