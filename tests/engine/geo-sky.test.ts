import { expect, test } from 'vitest';
import { bft, bftKmh, F, compass16, mapXY, km, angDiff } from '../../src/engine/geo';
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
