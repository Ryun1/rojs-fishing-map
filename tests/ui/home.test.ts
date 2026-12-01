import { expect, test } from 'vitest';
import { SPOTS } from '../../src/engine/data';
import { spotCond, type CondCtx, type Warning } from '../../src/engine/conditions';
import { rankSpots } from '../../src/engine/forecast';
import { whenAt } from '../../src/engine/time';
import { FIXTURES, liveFixture } from '../engine/fixtures';
import { FAIAL, PICO, SAO_JORGE, VIEWBOX } from '../../src/ui/map-paths';
import { cardLine, dials, markerLabel, rankMsg, rankedHeading, warnBanner, warnNote, worstText } from '../../src/ui/home';
import { fishPhoto } from '../../src/ui/fish';
import { readFileSync } from 'node:fs';

const live = liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.mid);
const ctx: CondCtx = { source: 'live', live, manual: null, warnings: [], gps: null };

test('the map paths are the legacy ones, unchanged', () => {
  const html = readFileSync('tests/legacy/index.html', 'utf8');
  expect(html).toContain('viewBox="' + VIEWBOX + '"');
  for (const d of [FAIAL, SAO_JORGE, PICO]) expect(html).toContain('d="' + d + '"');
});

test('ranked heading: a window across midnight says next day (legacy renderRanked)', () => {
  /* 00:00 UTC on 25 Nov is 23:00 on 24 Nov in the Azores. */
  expect(rankedHeading(whenAt(Date.UTC(2026, 10, 25, 0)), 3)).toBe('Best spots, Tue 24 Nov 23:00–02:00 next day');
  expect(rankedHeading(whenAt(Date.UTC(2026, 10, 24, 12)), 3)).toBe('Best spots, Tue 24 Nov 11:00–14:00');
});

test('card text: best fish, worst reason and the unsafe line', () => {
  const r = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', ctx);
  const mad = r.find((x) => x.spot.id === 'madalena')!;
  expect(cardLine(mad)).toBe('White seabream 85 at 11:00');
  expect(worstText(mad)).toBe('At worst: Waves about 0.9 m here; Fair from 0.7 m.');
  const rough = liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.rough);
  const u = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', { ...ctx, live: rough })[0];
  expect(cardLine(u)).toBe('No species score: unsafe for the whole window');
  const none = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', { ...ctx, live: null })[0];
  expect(cardLine(none)).toBe('');
  expect(worstText(none)).toBeNull();
});

test('rank message only when no spot has a forecast for the window', () => {
  const none = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', { ...ctx, live: null });
  expect(rankMsg(none, false)).toBe('No forecast loaded. Refresh the forecast, or enter conditions by hand under About.');
  expect(rankMsg(none, true)).toBe('The loaded forecast does not cover this window.');
  expect(rankMsg(rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', ctx), true)).toBeNull();
});

test('warning banner (legacy renderWarnBanner)', () => {
  const w: Warning[] = [{ awarenessLevelID: 'yellow', awarenessTypeName: 'Agitação Marítima', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: '2026-11-26T00:00:00' },
    { awarenessLevelID: 'orange', awarenessTypeName: 'Vento', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: 'soon' }];
  expect(warnBanner(w)).toBe('sea state (yellow) until Wed 25 Nov, 23:00; wind (orange).');
  expect(warnBanner([])).toBeNull();
  expect(warnBanner([{ ...w[0], awarenessTypeName: 'Trovoada', awarenessLevelID: 'orange' }])).toBe('thunderstorm (orange) until Wed 25 Nov, 23:00.');
});

test('warnings note (legacy test "warnings note")', () => {
  expect(warnNote(null, live)).toBe('Official warnings not checked.');
  expect(warnNote(live.at - 5 * 3600000, live)).toMatch(/^Official warnings not checked since \w{3} \d\d:\d\d\.$/);
  expect(warnNote(live.at - 5 * 3600000, live)).toBe('Official warnings not checked since Tue 03:00.');
  expect(warnNote(live.at, live)).toBe('');
  expect(warnNote(live.at - 5 * 3600000, null)).toBe('');
});

test('wind and sea dials: the mean wind and the biggest swell (legacy drawMap)', () => {
  const w = whenAt(Date.UTC(2026, 10, 24, 12)), conds = SPOTS.map((s, i) => spotCond(s, i, w, ctx));
  const d = dials(conds);
  expect(d.wind).toEqual({ from: 225, label: 'Wind F5' });
  expect(d.sea).toEqual({ from: 315, label: 'Sea 1.0 m' });
  const none = dials(SPOTS.map((s, i) => spotCond(s, i, w, { ...ctx, live: null })));
  expect(none).toEqual({ wind: null, sea: null });
});

test('marker names', () => {
  expect(markerLabel('Madalena', 1)).toBe('Madalena, Fair');
  expect(markerLabel('Madalena', null)).toBe('Madalena, no forecast');
});

test('fish photos come from img/, and the moray has none', () => {
  expect(fishPhoto('sargo')).toMatch(/img\/sargo\.jpg$/);
  expect(fishPhoto('moray')).toBeNull();
});
