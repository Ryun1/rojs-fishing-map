import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { CondCtx } from '../../src/engine/conditions';
import { SPECIES } from '../../src/engine/data';
import { fishWeek } from '../../src/engine/forecast';
import { FIXTURES, liveFixture } from '../engine/fixtures';
import { bestWeek, cachedWeek, CAVEAT, CAVEAT_LEAD, NEEDS_FORECAST, seasonOf, SOURCE, weekKey } from '../../src/ui/fishview';

const live = { ...liveFixture(Date.UTC(2026, 10, 23), 24 * 10, () => FIXTURES.mid), at: Date.UTC(2026, 10, 24, 9) };
const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };
const NOW = Date.UTC(2026, 10, 24, 11);

test('the caveat, source line and no-forecast note are the legacy text', () => {
  const html = readFileSync('index.html', 'utf8');
  expect(html).toContain('<p class="hazard"><b>' + CAVEAT_LEAD + '</b> ' + CAVEAT + '</p>');
  expect(html).toContain('<p class="fine">' + SOURCE + '</p>');
  expect(html).toContain("'" + NEEDS_FORECAST + "'");
});

test('seasonOf gives the legacy level for a month', () => {
  const sargo = SPECIES.find(s => s.id === 'sargo')!;
  const v = sargo.season[10];
  const s = seasonOf(sargo, 11);
  expect(s.value).toBe(Math.round(v * 100));
  expect(s.word).toBe(v >= 0.85 ? 'Peak' : v >= 0.6 ? 'High' : v >= 0.35 ? 'Medium' : 'Low');
});

test('weekKey changes with the forecast, warnings, local day, position and tide, not the time within a day', () => {
  const k = weekKey('sargo', ctx, NOW, null);
  expect(weekKey('sargo', ctx, NOW + 3600000, null)).toBe(k);
  expect(weekKey('veja', ctx, NOW, null)).not.toBe(k);
  expect(weekKey('sargo', { ...ctx, live: { ...live, at: live.at + 1 } }, NOW, null)).not.toBe(k);
  expect(weekKey('sargo', { ...ctx, warnings: [{ awarenessLevelID: 'red', awarenessTypeName: 'Agitação Marítima', idAreaAviso: 'ACE', startTime: '', endTime: '' }] }, NOW, null)).not.toBe(k);
  expect(weekKey('sargo', ctx, NOW + 864e5, null)).not.toBe(k);
  expect(weekKey('sargo', { ...ctx, gps: { lat: 38.5, lon: -28.5 } }, NOW, null)).not.toBe(k);
  expect(weekKey('sargo', ctx, NOW, 'high')).not.toBe(k);
});

test('bestWeek is the engine fishWeek, remembered', () => {
  const key = weekKey('moray', ctx, NOW, null);
  expect(cachedWeek(key)).toBeUndefined();
  const a = bestWeek('moray', ctx, NOW, null);
  expect(a).toEqual(fishWeek('moray', ctx, NOW, null));
  expect(cachedWeek(key)).toBe(a);
  expect(bestWeek('moray', ctx, NOW, null)).toBe(a);
});
