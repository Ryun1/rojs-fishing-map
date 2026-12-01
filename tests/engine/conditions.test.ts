import { expect, test } from 'vitest';
import golden from '../golden/cond.json';
import { activeWarnings, condSummary, rawFor, spotCond } from '../../src/engine/conditions';
import type { CondCtx, ManualValues, RatedCond } from '../../src/engine/conditions';
import { SPOTS } from '../../src/engine/data';
import { bftKmh } from '../../src/engine/geo';
import { sunTimes } from '../../src/engine/sky';
import { whenAt } from '../../src/engine/time';
import { expectGoldenEqual } from './golden';
import { FIXTURE_NAMES, TIMES, fixtureLive, liveFixture, WARN } from './fixtures';

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const iso = (u: number): string => new Date(u).toISOString().slice(0, 16) + 'Z';
const plain = (o: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(o));
const G = golden as unknown as Record<string, Record<string, unknown>>;

test('every golden cond case matches spotCond', () => {
  let n = 0;
  for (const name of FIXTURE_NAMES) {
    const { live, warnings } = fixtureLive(name);
    const ctx: CondCtx = { source: 'live', live, manual: null, warnings, gps: null };
    for (const u of TIMES) {
      const when = whenAt(u);
      SPOTS.forEach((sp, i) => {
        const key = iso(u) + '|' + sp.id;
        const c = plain(spotCond(sp, i, when, ctx)) as { sun: { rise: number; set: number } };
        c.sun = { rise: r6(c.sun.rise), set: r6(c.sun.set) };
        expectGoldenEqual(c, G[name][key], name + ' ' + key);
        n++;
      });
    }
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

test('GPS moves the sun times', () => {
  const gps = { lat: 38.0, lon: -27.0 };
  const c = spotCond(SPOTS[0], 0, when, liveCtx({ gps }));
  expect(c.sun).toEqual(sunTimes(when.y, when.month, when.d, gps.lat, gps.lon));
  expect(c.sun).not.toEqual(spotCond(SPOTS[0], 0, when, liveCtx()).sun);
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
