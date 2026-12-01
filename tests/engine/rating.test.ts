import { expect, test } from 'vitest';
import { spotCond } from '../../src/engine/conditions';
import type { CondCtx, ManualValues } from '../../src/engine/conditions';
import { LIMITS, SPOTS } from '../../src/engine/data';
import { limitsFor, surgeFactor } from '../../src/engine/rating';
import { whenAt } from '../../src/engine/time';

const MAD = SPOTS.find((s) => s.id === 'madalena')!;
const when = whenAt(Date.UTC(2026, 10, 24, 12)); /* daytime */

/* Madalena, daytime, calm wind, swell from 340 (inside its open sector 320-35, so exposure 1), no warnings. */
function rateMad(h: number, per: number | null) {
  const manual: ManualValues = { sst: 19, waveH: h, waveDir: 340, wavePer: per, windF: 0, windDir: 340 };
  const ctx: CondCtx = { source: 'manual', live: null, manual, warnings: [], gps: null };
  const c = spotCond(MAD, 0, when, ctx);
  expect(c.night).toBe(false);
  expect(c.exposure).toBe(1);
  expect(c.eff).toBeCloseTo(h, 9);
  return c.rating!;
}

test('surge factor grows with period from 9 s and is capped at 1.8', () => {
  expect(surgeFactor(null, LIMITS)).toBe(1);
  expect(surgeFactor(undefined, LIMITS)).toBe(1);
  expect(surgeFactor(8, LIMITS)).toBe(1);
  expect(surgeFactor(9, LIMITS)).toBe(1);
  expect(surgeFactor(12, LIMITS)).toBeCloseTo(1.333, 3);
  expect(surgeFactor(20, LIMITS)).toBe(1.8);
});

test('the step rule keys are gone and the surge keys are set', () => {
  const L = limitsFor(MAD) as Record<string, unknown>;
  expect(L.unsafeWaveLong).toBeUndefined();
  expect(L.longPeriod).toBeUndefined();
  expect(L.surgeRefPeriod).toBe(9);
  expect(L.surgeMax).toBe(1.8);
});

test('long period swell is rated higher than the same height at a short period', () => {
  expect(rateMad(1.6, 12).level).toBe(3);
  expect(rateMad(1.6, 8).level).toBe(2);
  expect(rateMad(1.3, 14).level).toBe(3);
  const fair = rateMad(0.6, 13);
  expect(fair.level).toBe(1);
  expect(fair.why[0]).toContain('counted as 0.9 m');
});

test('why text names the surge only when the factor is above 1.05', () => {
  const long = rateMad(1.6, 12);
  expect(long.why[0]).toBe('Waves about 1.6 m here, counted as 2.1 m for the 12 s swell; the Unsafe limit is 2.0 m.');
  expect(rateMad(1.6, 8).why[0]).toBe('Waves about 1.6 m here; Poor from 1.2 m.');
  expect(rateMad(1.6, 9.4).why[0]).toBe('Waves about 1.6 m here; Poor from 1.2 m.');
  expect(rateMad(0.3, 13).ok).toBe('Waves about 0.3 m here (counted as 0.4 m for the 13 s swell) and wind force 0 are under every limit.');
  expect(rateMad(0.3, 8).ok).toBe('Waves about 0.3 m here and wind force 0 are under every limit.');
});

test('manual values with no period are not surged', () => {
  expect(rateMad(1.6, null).level).toBe(2);
  expect(rateMad(1.6, null).why[0]).toBe('Waves about 1.6 m here; Poor from 1.2 m.');
});
