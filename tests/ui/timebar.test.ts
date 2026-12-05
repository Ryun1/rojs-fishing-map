import { expect, test } from 'vitest';
import { SPOTS } from '../../src/engine/data';
import type { WeekDay } from '../../src/engine/forecast';
import { sunTimes } from '../../src/engine/sky';
import { hm, hmLocal, whenAt, whenLocal } from '../../src/engine/time';
import { activePreset, cellIndex, dayLabel, dayParts, halfHours, keyStep, sameTimeOn, touchIntent, spokenAt, stripSpot, sunPresetStart, sunStart, tomorrowDawn, valueText, weekDates } from '../../src/ui/timebar';

const at = (date: string, time: string): number => whenLocal(date, time).utc;

test('weekDates gives seven local days from today', () => {
  const days = weekDates(Date.UTC(2026, 10, 24, 0, 30)); // 23:30 on the 23rd in the Azores
  expect(days.map(d => d.date)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']);
  expect(dayLabel(days[1])).toBe('Tue 24 Nov');
});

test('halfHours covers the local day, with 50 steps when the clocks go back', () => {
  expect(halfHours(2026, 11, 24)).toHaveLength(48);
  const oct = halfHours(2026, 10, 25);
  expect(oct).toHaveLength(50);
  expect(oct.slice(0, 5).map(c => hmLocal(c.utc))).toEqual(['00:00', '00:30', '00:00', '00:30', '01:00']);
  expect(halfHours(2026, 3, 29)).toHaveLength(46);
});

test('cellIndex finds the half hour holding a moment', () => {
  const cells = halfHours(2026, 11, 24);
  expect(cellIndex(cells, at('2026-11-24', '09:00'))).toBe(18);
  expect(cellIndex(cells, at('2026-11-24', '09:29'))).toBe(18);
  expect(cellIndex(cells, at('2026-11-25', '09:00'))).toBe(-1);
});

test('sameTimeOn keeps the time of day, clamped on clock-change days', () => {
  expect(hmLocal(sameTimeOn(2026, 11, 26, at('2026-11-24', '09:30')))).toBe('09:30');
  expect(whenAt(sameTimeOn(2026, 11, 26, at('2026-11-24', '09:30'))).d).toBe(26);
  /* 00:30 does not exist on 29 March: the first half hour after it is used. */
  const s = sameTimeOn(2026, 3, 29, at('2026-03-28', '00:30'));
  expect(whenAt(s).local).toBe('2026-03-29T01:00');
  /* 00:30 happens twice on 25 October: the first is used. */
  expect(sameTimeOn(2026, 10, 25, at('2026-10-24', '00:30'))).toBe(Date.UTC(2026, 9, 25, 0, 30));
});

test('keyStep: arrows move one half hour, PageUp and PageDown three hours, Home and End the day ends', () => {
  expect(keyStep('ArrowRight', 10, 48)).toBe(11);
  expect(keyStep('ArrowUp', 10, 48)).toBe(11);
  expect(keyStep('ArrowLeft', 10, 48)).toBe(9);
  expect(keyStep('ArrowDown', 0, 48)).toBe(0);
  expect(keyStep('PageUp', 10, 48)).toBe(16);
  expect(keyStep('PageDown', 3, 48)).toBe(0);
  expect(keyStep('Home', 10, 48)).toBe(0);
  expect(keyStep('End', 10, 50)).toBe(49);
  expect(keyStep('a', 10, 48)).toBeNull();
});

test('dayParts takes the best level per part of the day across spots, or one spot', () => {
  const wd = { y: 2026, m: 11, d: 24, date: '2026-11-24', k: 0, row: [[2, 1, null], [1, 3, null], [3, 3, null], [2, 2, null], [2, 2, null]] } as WeekDay;
  expect(dayParts([wd], '2026-11-24')).toEqual([1, 1, null]);
  expect(dayParts([wd], '2026-11-24', 1)).toEqual([1, 3, null]);
  expect(dayParts(null, '2026-11-24')).toEqual([null, null, null]);
  expect(dayParts([wd], '2026-11-25')).toEqual([null, null, null]);
});

test('sunStart ports legacy setTimeFor', () => {
  const m = SPOTS[0], sun = sunTimes(2026, 11, 24, m.lat, m.lon);
  expect(sunStart(2026, 11, 24, m, 'dawn')).toBe(Math.max(0, Math.floor((sun.rise - 60) / 15) * 15));
  expect(sunStart(2026, 11, 24, m, 'dusk')).toBe(Math.max(0, Math.floor((sun.set - 120) / 15) * 15));
});

test('valueText reads the date, time and level', () => {
  expect(valueText(at('2026-11-24', '07:30'), 1, 'Madalena')).toBe('Tue 24 Nov 07:30, Fair at Madalena');
  expect(valueText(at('2026-11-24', '07:30'), null, 'Madalena')).toBe('Tue 24 Nov 07:30, no forecast');
});

test('touchIntent: sideways moves drag, vertical moves scroll, a still lift taps', () => {
  expect(touchIntent(3, 2, false)).toBe('wait');
  expect(touchIntent(8, 3, false)).toBe('commit');
  expect(touchIntent(-8, 3, false)).toBe('commit');
  expect(touchIntent(4, 12, false)).toBe('drop');
  expect(touchIntent(7, 7, false)).toBe('drop');
  expect(touchIntent(2, 4, true)).toBe('commit');
  expect(touchIntent(0, 20, true)).toBe('drop');
});

test('tomorrowDawn starts the Dawn window on the next local day', () => {
  const dawn25 = whenLocal('2026-11-25', hm(sunStart(2026, 11, 25, SPOTS[0], 'dawn'))).utc;
  expect(tomorrowDawn(Date.UTC(2026, 10, 24, 14), SPOTS[0])).toBe(dawn25);
  /* 00:30 UTC on 25 Nov is 23:30 on 24 Nov in the Azores: tomorrow is still the 25th. */
  expect(tomorrowDawn(Date.UTC(2026, 10, 25, 0, 30), SPOTS[0])).toBe(dawn25);
});

test('sunPresetStart is the Dawn or Dusk start on the local day holding the time', () => {
  const m = SPOTS[0];
  const dawn = whenLocal('2026-11-24', hm(sunStart(2026, 11, 24, m, 'dawn'))).utc;
  const dusk = whenLocal('2026-11-24', hm(sunStart(2026, 11, 24, m, 'dusk'))).utc;
  expect(sunPresetStart(at('2026-11-24', '13:00'), m, 'dawn')).toBe(dawn);
  expect(sunPresetStart(at('2026-11-24', '23:30'), m, 'dusk')).toBe(dusk);
});

test('activePreset names the preset the window is, Tomorrow over Dawn, else null', () => {
  const m = SPOTS[0], now = at('2026-11-24', '10:00');
  const dawn = sunPresetStart(now, m, 'dawn'), dusk = sunPresetStart(now, m, 'dusk'), tom = tomorrowDawn(now, m);
  expect(activePreset(now, 3, true, now, m)).toBe('now');
  expect(activePreset(now, 2, true, now, m)).toBe('now');
  expect(activePreset(dawn, 3, false, now, m)).toBe('dawn');
  expect(activePreset(dusk, 3, false, now, m)).toBe('dusk');
  /* Tomorrow's window is also Dawn on that day: Tomorrow wins. */
  expect(sunPresetStart(tom, m, 'dawn')).toBe(tom);
  expect(activePreset(tom, 3, false, now, m)).toBe('tomorrow');
  /* Dawn on the day after tomorrow is Dawn, not Tomorrow. */
  const later = sunPresetStart(at('2026-11-26', '12:00'), m, 'dawn');
  expect(activePreset(later, 3, false, now, m)).toBe('dawn');
  /* A moved time, or another window length, is no preset. */
  expect(activePreset(dawn + 1800000, 3, false, now, m)).toBeNull();
  expect(activePreset(now, 3, false, now, m)).toBeNull();
  expect(activePreset(dawn, 2, false, now, m)).toBeNull();
  expect(activePreset(tom, 4, false, now, m)).toBeNull();
});

test('stripSpot: the screen\'s spot, else the verdict\'s, else the best-ranked rated spot, else the chosen one', () => {
  const ranked = [{ i: 4, level: 1 }, { i: 2, level: 2 }];
  expect(stripSpot(3, 1, ranked, 0)).toBe(3);
  expect(stripSpot(-1, 1, ranked, 0)).toBe(1);
  expect(stripSpot(-1, undefined, ranked, 0)).toBe(4);
  expect(stripSpot(-1, undefined, [{ i: 4, level: null }], 5)).toBe(5);
  expect(stripSpot(-1, undefined, [], 5)).toBe(5);
});

test('spokenAt reads like the slider: no forecast without one', () => {
  const ctx = { source: 'live' as const, live: null, manual: null, warnings: [], gps: null };
  expect(spokenAt(at('2026-11-24', '07:30'), 0, ctx, null)).toBe('Tue 24 Nov 07:30, no forecast');
});
