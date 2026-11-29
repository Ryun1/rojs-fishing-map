import { expect, test } from 'vitest';
import { whenAt, whenLocal, hm, fmtWhen, localMidnight } from '../../src/engine/time';

test('whenAt matches readWhen', () => {
  const w = whenLocal('2026-11-24', '07:30');
  expect(whenAt(w.utc)).toEqual(w);
});

test('whenAt across DST', () => {
  expect(whenAt(Date.UTC(2026, 9, 25, 0, 30)).local).toBe('2026-10-25T00:30');
  expect(whenAt(Date.UTC(2026, 9, 25, 2, 30)).local).toBe('2026-10-25T01:30');
});

test('hm, fmtWhen and localMidnight', () => {
  expect(hm(-30)).toBe('23:30');
  expect(fmtWhen(whenLocal('2026-11-24', '12:58'))).toBe('Tue 24 Nov, 12:58');
  expect(fmtWhen(whenLocal('2026-11-24', '12:58'), true)).toBe('Tue 24 Nov 2026, 12:58');
  expect(whenAt(localMidnight(2026, 11, 24)).local).toBe('2026-11-24T00:00');
});
