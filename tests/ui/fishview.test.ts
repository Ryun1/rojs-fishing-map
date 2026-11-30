import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { CondCtx } from '../../src/engine/conditions';
import { SPECIES } from '../../src/engine/data';
import { fishWeek } from '../../src/engine/forecast';
import { FIXTURES, liveFixture } from '../engine/fixtures';
import { bestWeek, cachedWeek, CAVEAT, CAVEAT_LEAD, fishOrder, NEEDS_FORECAST, seasonOf, SOURCE, weekKey } from '../../src/ui/fishview';

const live = { ...liveFixture(Date.UTC(2026, 10, 23), 24 * 10, () => FIXTURES.mid), at: Date.UTC(2026, 10, 24, 9) };
const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };
const NOW = Date.UTC(2026, 10, 24, 11);

test('the caveat, source line and no-forecast note are the legacy text', () => {
  const html = readFileSync('tests/legacy/index.html', 'utf8');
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

test('weekKey changes with the forecast, warnings, half hour, position and tide, not the time within a half hour', () => {
  const k = weekKey('sargo', ctx, NOW, null);
  /* NOW is on a half-hour boundary: the same half hour keeps the key, the next one changes it. */
  expect(weekKey('sargo', ctx, NOW + 1799999, null)).toBe(k);
  expect(weekKey('sargo', ctx, NOW + 1800000, null)).not.toBe(k);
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

test('bestWeek recomputes each half hour, so today drops a half hour once it is over', () => {
  /* Today's best half hour seen from early morning; while it is in progress it stays, once over it must be gone. */
  const a = bestWeek('veja', ctx, Date.UTC(2026, 10, 24, 6), null)[0].best;
  if (!a) throw new Error('veja should have a best time on the 24th');
  const slot = a.utc;
  const inProgress = slot + 600000;
  expect(bestWeek('veja', ctx, inProgress, null)[0].best?.utc).toBe(slot);
  const later = bestWeek('veja', ctx, slot + 1800000, null);
  expect(later).not.toBe(bestWeek('veja', ctx, inProgress, null));
  expect(later[0].best?.utc ?? Infinity).toBeGreaterThanOrEqual(slot + 1800000);
});

/* Legacy 'a fish with no landings curve says its season is estimated': last in the season ranking, 'No data', no number. */
test('a fish with no landings curve says its season is estimated', () => {
  const liz = SPECIES.find(s => s.id === 'lizardfish')!;
  expect(seasonOf(liz, 11)).toEqual({ value: null, word: 'No data', cls: '' });
  for (let m = 1; m <= 12; m++) {
    const order = fishOrder(SPECIES.map(sp => ({ sp, score: null })), m).map(x => x.sp.id);
    expect(order[order.length - 1]).toBe('lizardfish');
    /* The rest as legacy renderSeasons: season strength for the month, then name. */
    const rest = SPECIES.filter(s => s.id !== 'lizardfish').sort((a, b) => b.season[m - 1] - a.season[m - 1] || a.name.localeCompare(b.name)).map(s => s.id);
    expect(order.slice(0, -1)).toEqual(rest);
  }
  /* A score still comes first. */
  const scored = fishOrder(SPECIES.map(sp => ({ sp, score: sp.id === 'lizardfish' ? 50 : null })), 11);
  expect(scored[0].sp.id).toBe('lizardfish');
});
