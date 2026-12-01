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
    expect(moonInfo(y, m, d)).toBe(legacy.moonInfo(y, m, d));
  }
  expect(moonInfo(2026, 11, 24)).toBe(legacy.moonInfo(2026, 11, 24));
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
  expect(exposure(m, 90, false, 14)).toBeGreaterThanOrEqual(0.4);
  for (let p = 8; p < 16; p++) expect(exposure(m, 90, false, p + 1)).toBeGreaterThanOrEqual(exposure(m, 90, false, p));
  expect(exposure(m, 90, false, 14)).toBeGreaterThan(today);
  expect(exposure(m, 340, false, 14)).toBe(1);
  expect(exposure(m, 340, false, 3)).toBe(1);
  expect(exposure(m, 90, true, 14)).toBe(exposure(m, 90, true));
});
