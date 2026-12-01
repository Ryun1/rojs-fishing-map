import { expect, test } from 'vitest';
import { bft, bftKmh, F, compass16, mapXY, km, angDiff, lerpDir, exposure } from '../../src/engine/geo';
import { SPOTS } from '../../src/engine/data';
import { sunTimes, moonInfo, phaseOf } from '../../src/engine/sky';

test('geo helpers', () => {
  expect(bft(0)).toBe(0);
  expect(bft(30)).toBe(5);
  expect(F(30)).toBe('F5');
  expect(bftKmh(3)).toBe(15.5);
  expect(compass16(-10)).toBe('N');
  expect(angDiff(350, 10)).toBe(20);
  expect(mapXY(38.7, -28.68)).toEqual([0, 0]);
  expect(km({ lat: 38, lon: -28 }, { lat: 38, lon: -28 })).toBe(0);
});

test('sun, moon and phase', () => {
  const s = sunTimes(2026, 11, 24, 38.5, -28.5);
  expect(s.rise).toBeGreaterThan(360);
  expect(s.rise).toBeLessThan(500);
  expect(s.set).toBeGreaterThan(1000);
  expect(phaseOf(s.rise, s.rise, s.set)).toBe('dawn');
  expect(phaseOf(720, s.rise, s.set)).toBe('day');
  expect(phaseOf(0, s.rise, s.set)).toBe('night');
  expect(moonInfo(2026, 11, 24)).toMatch(/% lit, .*tide/);
});

import { readFileSync } from 'node:fs';

test('sunTimes and moonInfo match the legacy code and goldens', () => {
  const html = readFileSync('tests/legacy/index.html', 'utf8');
  const code = html.slice(html.indexOf('var AZF'), html.indexOf('function km('));
  const legacy = new Function('clamp', code + '\nreturn { sunTimes: sunTimes, moonInfo: moonInfo };')(
    (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
  ) as { sunTimes: typeof sunTimes; moonInfo: typeof moonInfo };
  // golden cond.json (rounded to 6 dp): madalena, key 2026-11-24T00:30Z = local 2026-11-23
  const s = sunTimes(2026, 11, 23, 38.53622, -28.53302);
  expect(Math.round(s.rise * 1e6) / 1e6).toBe(464.26129);
  expect(Math.round(s.set * 1e6) / 1e6).toBe(1057.428372);
  for (const [y, m, d] of [[2026, 11, 24], [2026, 6, 21], [2027, 3, 28], [2026, 10, 25], [2028, 2, 29]]) {
    expect(sunTimes(y, m, d, 38.5, -28.4)).toEqual(legacy.sunTimes(y, m, d, 38.5, -28.4));
    expect(moonInfo(y, m, d).split(', ').slice(0, 2)).toEqual(legacy.moonInfo(y, m, d).split(', ').slice(0, 2));
  }
  expect(moonInfo(2026, 11, 24).split(', ').slice(0, 2)).toEqual(legacy.moonInfo(2026, 11, 24).split(', ').slice(0, 2));
});

test('lerpDir goes the short way round', () => {
  expect(lerpDir(350, 10, 0.5)).toBe(0);
  expect(lerpDir(10, 350, 0.25)).toBe(5);
  expect(lerpDir(90, 90, 0.7)).toBe(90);
});

test('exposure of long swell bends round headlands, short swell and wind sea do not', () => {
  const m = SPOTS.find((x) => x.id === 'madalena')!;
  const today = exposure(m, 90, false);
  expect(exposure(m, 90, false, 8)).toBe(today);
  expect(exposure(m, 90, false, 5)).toBe(today);
  expect(exposure(m, 90, false, null)).toBe(today);
  /* Behind the island the floor rises from 0.15 at 8 s to 0.25 at 14 s and stays there. */
  expect(exposure(m, 150, false, 8)).toBe(0.15);
  expect(exposure(m, 150, false, 11)).toBeCloseTo(0.2, 12);
  expect(exposure(m, 150, false, 14)).toBeCloseTo(0.25, 12);
  expect(exposure(m, 150, false, 18)).toBeCloseTo(0.25, 12);
  expect(exposure(m, 90, false, 14)).toBeCloseTo(1 - 55 / 75, 12);
  for (let p = 8; p < 16; p++) expect(exposure(m, 90, false, p + 1)).toBeGreaterThanOrEqual(exposure(m, 90, false, p));
  expect(exposure(m, 90, false, 14)).toBeGreaterThan(today);
  expect(exposure(m, 340, false, 14)).toBe(1);
  expect(exposure(m, 340, false, 3)).toBe(1);
  expect(exposure(m, 90, true, 14)).toBe(exposure(m, 90, true));
});

test('moonInfo calls spring and neap from the predicted tidal range, which lags the moon', () => {
  const syn = 29.530588;
  const ageOf = (d: number): number => {
    const jd = Date.UTC(2026, 11, d, 12) / 864e5 + 2440587.5;
    return (((jd - 2451550.1) % syn) + syn) % syn;
  };
  // Distance in days to the nearest of the given phases (in quarters of a synodic month). The range follows the
  // moon only loosely (the lag and the perigee cycle shift it by a few days either way), so allow 4.5 days.
  const near = (age: number, phases: number[]): number =>
    Math.min(...phases.map((p) => { const x = Math.abs(age - p * syn / 4); return Math.min(x, syn - x); }));
  let spring = 0, neap = 0;
  for (let d = 1; d <= 31; d++) {
    const info = moonInfo(2026, 12, d);
    const a = ageOf(d);
    if (info.includes('spring tides')) {
      spring++;
      expect(near(a, [0, 2])).toBeLessThanOrEqual(4.5);
    } else if (info.includes('neap tides')) {
      neap++;
      expect(near(a, [1, 3])).toBeLessThanOrEqual(4.5);
    }
  }
  expect(spring).toBeGreaterThanOrEqual(5);
  expect(neap).toBeGreaterThanOrEqual(5);
});

test('moonInfo keeps its format', () => {
  expect(moonInfo(2026, 12, 5)).toMatch(/^[A-Za-z ]+, \d+% lit, (spring tides, larger tidal range|neap tides, smaller tidal range|mid-range tides)$/);
});
