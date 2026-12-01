import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { SPECIES } from '../../src/engine/data';
import { CAVEAT, CAVEAT_LEAD, fishOrder, NEEDS_FORECAST, seasonOf, SOURCE } from '../../src/ui/fishview';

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
