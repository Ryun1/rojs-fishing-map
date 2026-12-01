import { expect, test } from 'vitest';
import golden from '../golden/score.json';
import { SPECIES, SPOTS } from '../../src/engine/data';
import { spotCond } from '../../src/engine/conditions';
import type { CondCtx, RatedCond } from '../../src/engine/conditions';
import { anomText, factorRows, labelOf, peakText, rankAt, scoreFor, seasonAt, seasonLevel, sstNormal, steepOf, ctxFor } from '../../src/engine/species';
import type { Score, ScoreInput } from '../../src/engine/species';
import { whenAt } from '../../src/engine/time';
import type { Species, Spot } from '../../src/engine/types';
import { expectGoldenEqual } from './golden';
import { buildScoreGolden } from './golden-build';
import { FIXTURE_NAMES, TIMES, fixtureLive } from './fixtures';

const G = golden as unknown as Record<string, Record<string, { ctx: Record<string, unknown> & { sun: { rise: number; set: number } }; species: Record<string, unknown> }>>;
const S = (id: string): Species => SPECIES.filter((x) => x.id === id)[0];
const P = (id: string): Spot => SPOTS.filter((x) => x.id === id)[0];
const cx = (o: Partial<ScoreInput> = {}): ScoreInput => ({ month: 7, anom: 0, eff: 0.8, phase: 'dawn', moving: true, danger: false, ...o });
const PHASES = ['dawn', 'day', 'dusk', 'night'] as const;

test('every golden score case matches ctxFor and scoreFor', () => {
  const built = buildScoreGolden();
  let n = 0;
  for (const name of FIXTURE_NAMES) {
    for (const key of Object.keys(G[name])) { expectGoldenEqual(built[name][key], G[name][key], name + ' ' + key); n++; }
    expect(Object.keys(built[name]).length, name).toBe(TIMES.length * SPOTS.length);
  }
  expect(n).toBe(FIXTURE_NAMES.length * TIMES.length * SPOTS.length);
});

test('tide override', () => {
  const { live } = fixtureLive('calm');
  const when = whenAt(Date.UTC(2026, 10, 24, 10));
  const c = spotCond(SPOTS[0], 0, when, { source: 'live', live, manual: null, warnings: [], gps: null }) as RatedCond;
  expect(ctxFor(when, c, 'high').moving).toBe(false);
  expect(ctxFor(when, c, 'low').moving).toBe(false);
  expect(ctxFor(when, c, 'falling').moving).toBe(true);
  expect(ctxFor(when, c, 'high').flow).toBe(0);
  expect(ctxFor(when, c, 'low').flow).toBe(0);
  expect(ctxFor(when, c, 'falling').flow).toBe(1);
  expect(ctxFor(when, c, 'rising').flow).toBe(1);
  expect(ctxFor(when, c, null)).toEqual(ctxFor(when, c));
  expect(ctxFor(when, c).moving).toBe(c.tide?.state === 'rising' || c.tide?.state === 'falling');
});

test('normal on day 366', () => {
  const v = sstNormal(2028, 12, 31);
  expect(typeof v === 'number' && !isNaN(v)).toBe(true);
  expect(v).toBe(sstNormal(2027, 12, 31));
});
test('normal follows the year', () => {
  expect(sstNormal(2026, 8, 20)).toBeGreaterThan(22);
  expect(sstNormal(2026, 3, 1)).toBeLessThan(17);
});
test('steepness', () => {
  expect(steepOf(P('madalena'))).toBe(0);
  expect(steepOf(P('saoroque'))).toBeGreaterThan(0.95);
  const l = steepOf(P('lajes'));
  expect(l).toBeGreaterThan(0.5);
  expect(l).toBeLessThan(0.6);
});
test('species fields', () => {
  SPECIES.forEach((sp) => {
    expect(sp.base > 0 && sp.base <= 1, sp.id + ' base').toBe(true);
    expect(sp.deep >= -1 && sp.deep <= 1, sp.id + ' deep').toBe(true);
    expect(typeof sp.warm, sp.id + ' warm').toBe('number');
    expect(['measured', 'estimated']).toContain(sp.ev.time);
  });
  expect(S('veja').time.night).toBe(0);
});
test('every fish can reach Possible', () => {
  SPECIES.forEach((sp) => {
    let best = 0;
    for (let m = 1; m <= 12; m++) PHASES.forEach((ph) => SPOTS.forEach((spot) => { best = Math.max(best, scoreFor(sp, spot, cx({ month: m, phase: ph })).score); }));
    expect(best, sp.id).toBeGreaterThanOrEqual(45);
  });
});
test('rare fish rank lower out of season', () => {
  const c = cx({ month: 11, phase: 'day' }), sargo = scoreFor(S('sargo'), P('ponta'), c).score;
  expect(sargo).toBeGreaterThan(scoreFor(S('amberjack'), P('ponta'), c).score);
  expect(sargo).toBeGreaterThan(scoreFor(S('bonito'), P('ponta'), c).score);
});
test('veja at night', () => {
  const r = scoreFor(S('veja'), P('ponta'), cx({ phase: 'night' }));
  expect(r.score).toBe(0);
  expect(r.why).toContain('Does not feed after dark');
});
test('habitat', () => {
  const c = cx({ month: 8, phase: 'dusk' });
  expect(scoreFor(S('barracuda'), P('saoroque'), c).score).toBeGreaterThan(scoreFor(S('barracuda'), P('madalena'), c).score);
  expect(scoreFor(S('sargo'), P('madalena'), c).score).toBeGreaterThanOrEqual(scoreFor(S('sargo'), P('saoroque'), c).score);
});
test('temperature fades in', () => {
  const t = (a: number): number => scoreFor(S('barracuda'), P('ponta'), cx({ month: 8, phase: 'dawn', anom: a })).adj.temp;
  expect(S('barracuda').warm).toBe(1);
  expect(t(0.5)).toBe(0);
  expect(t(1.0)).toBeCloseTo(0.025, 10);
  expect(t(2.5)).toBeCloseTo(0.1, 10);
  expect(t(4)).toBeCloseTo(0.1, 10);
  expect(t(-1.0)).toBeCloseTo(-0.025, 10);
  const sc = (a: number): Score => scoreFor(S('barracuda'), P('ponta'), cx({ month: 8, phase: 'dawn', anom: a }));
  expect(sc(0.4).score).toBe(sc(0).score);
  expect(sc(2).score).toBeGreaterThan(sc(0).score);
  expect(sc(-2).score).toBeLessThan(sc(0).score);
  expect(sc(-2).why).toContain('cooler than normal');
});
test('null sst gives no temperature adjustment', () => {
  expect(scoreFor(S('barracuda'), P('ponta'), cx({ anom: null })).adj.temp).toBe(0);
});
test('anomaly wording uses the 0.5 threshold', () => {
  expect(anomText(0.6)).toBe('0.6 °C warmer than normal');
  expect(anomText(0.4)).toBe('about normal for the date');
});
test('missing sea temperature', () => {
  const r = scoreFor(S('barracuda'), P('ponta'), cx({ anom: null }));
  expect(Number.isFinite(r.score)).toBe(true);
  expect(r.adj.temp).toBe(0);
});
test('unsafe cap', () => {
  SPECIES.forEach((sp) => expect(scoreFor(sp, P('ponta'), cx({ danger: true })).score, sp.id).toBeLessThanOrEqual(15));
});
test('score range', () => {
  SPECIES.forEach((sp) => SPOTS.forEach((spot) => PHASES.forEach((ph) => [-3, 0, 3].forEach((a) => [0, 1, 3].forEach((e) => {
    for (let m = 1; m <= 12; m++) {
      const s = scoreFor(sp, spot, cx({ month: m, phase: ph, anom: a, eff: e })).score;
      expect(s === Math.round(s) && s >= 0 && s <= 100, sp.id + ' ' + s).toBe(true);
    }
  })))));
});
test('evidence in reasons', () => {
  PHASES.forEach((ph) => SPECIES.forEach((sp) => SPOTS.forEach((spot) => [1, 7].forEach((m) => {
    const w = scoreFor(sp, spot, cx({ month: m, phase: ph })).why;
    expect(w).toMatch(/\((measured|estimated|angler lore)\)\.$|good spot for it\.$/);
  }))));
});
test('fallback reason only for strong scores', () => {
  const r = scoreFor(S('sargo'), P('ponta'), cx({ month: 3, phase: 'day' }));
  expect(r.score).toBeLessThan(70);
  expect(r.why).not.toContain('good spot for it');
  expect(r.why).toMatch(/\((measured|estimated|angler lore)\)\.$/);
});

/* Legacy DOM tests, ported to the data behind them. */
test('no forecast ranks by base and season', () => {
  const when = whenAt(Date.UTC(2026, 6, 15, 10));
  const c = spotCond(SPOTS[0], 0, when, { source: 'live', live: null, manual: null, warnings: [], gps: null });
  expect(c.rating).toBeNull();
  const rk = rankAt(SPOTS[0], c, when);
  expect(rk.length).toBe(SPECIES.length);
  expect(rk[0].sp.id).not.toBe('amberjack');
  expect(rk.every((x) => x.r.f === null && x.r.why === '')).toBe(true);
  expect(rk.map((x) => x.r.score)).toEqual(rk.map((x) => x.r.score).slice().sort((a, b) => b - a));
  expect(rk[0].r.score).toBe(Math.round(rk[0].sp.base * rk[0].sp.season[6] * 100));
  expect(factorRows(rk[0].r, 7, rk[0].sp)).toEqual([]);
});
const when24 = whenAt(Date.UTC(2026, 10, 24, 10));
const calmCond = (sst?: number): RatedCond => {
  const { live } = fixtureLive('calm');
  if (sst !== undefined) live.m.forEach((m) => m.sea_surface_temperature.fill(sst));
  return spotCond(SPOTS[0], 0, when24, { source: 'live', live, manual: null, warnings: [], gps: null }) as RatedCond;
};
test('breakdown shows evidence', () => {
  const c = calmCond();
  const veja = rankAt(SPOTS[0], c, when24).filter((x) => x.sp.id === 'veja')[0];
  const rows = factorRows(veja.r, 11, veja.sp);
  expect(rows.map((x) => x.label)).toEqual(['Caught from the shore', 'Season', 'Time of day', 'This spot', 'Conditions']);
  const ev = rows.map((x) => x.evidence);
  expect(ev).toContain('measured');
  expect(ev).toContain('estimated');
  expect(ev[4]).toBe('mixed');
  expect(ev[2]).toBe(veja.sp.ev.time);
  /* "multiplied together" is footnote HTML text: ported with the UI. */
});
test('conditions row adds up', () => {
  const c = calmCond(20.5);
  const veja = rankAt(SPOTS[0], c, when24).filter((x) => x.sp.id === 'veja')[0];
  const r = veja.r as Score;
  const row = factorRows(r, 11, veja.sp)[4];
  expect(row.key).toBe('cond');
  expect(row.value).toBe(Math.round(r.adj.temp * 100) + Math.round(r.adj.wave * 100) + Math.round(r.adj.tide * 100));
});
test('what-if without a sea temperature still rates', () => {
  const when = when24;
  const c = spotCond(SPOTS[0], 0, when, { source: 'manual', live: null, warnings: [], gps: null, manual: { sst: null, waveH: 0.5, waveDir: 315, wavePer: null, windF: 3, windDir: 90 } }) as RatedCond;
  expect(ctxFor(when, c).anom).toBeNull();
  const rk = rankAt(SPOTS[0], c, when, 'high');
  expect(rk.length).toBe(SPECIES.length);
  expect(rk.every((x) => x.r.f !== null)).toBe(true);
});
test('labels and season words', () => {
  expect(labelOf(70)[1]).toBe('Likely');
  expect(labelOf(45)).toEqual(['lk1', 'Possible']);
  expect(labelOf(44)).toEqual(['lk0', 'Unlikely']);
  expect(seasonLevel(0.9)[0]).toBe('Peak');
  expect(seasonLevel(0.1)).toEqual(['Low', 'lk0']);
  expect(peakText(S('veja')).startsWith('Peaks ')).toBe(true);
});
/* Skipped (pure DOM, ported in the UI tasks): 'sea line says normal', 'how-to has no temperature gate'. */

/* Legacy 'a fish with no landings curve says its season is estimated' (engine part; the list order is in tests/e2e/fish.spec.ts). */
test('a fish with no landings curve says its season is estimated', () => {
  const liz = S('lizardfish');
  expect(liz.ev.season).toBe('estimated');
  expect(peakText(liz)).toBe('No season data, a flat guess');
  expect(peakText({ ...S('sargo'), season: Array(12).fill(0.7) })).toBe('Same all year');
  expect(peakText(S('sargo'))).toMatch(/^Peaks /);
  const c = calmCond();
  const rk = rankAt(SPOTS[0], c, when24);
  const rows = (id: string) => { const x = rk.filter((y) => y.sp.id === id)[0]; return factorRows(x.r, 11, x.sp); };
  expect(rows('lizardfish')[1].evidence).toBe('estimated');
  expect(rows('sargo')[1].evidence).toBe('measured');
  /* With a (made-up) weak season the reason names the season evidence. */
  const lowLiz = { ...liz, season: Array(12).fill(0.1) };
  expect(scoreFor(lowLiz, P('ponta'), cx({ month: 11, phase: 'day' })).why).toBe('Out of its usual season in November (estimated).');
  expect(scoreFor({ ...S('bonito'), season: Array(12).fill(0.1) }, P('ponta'), cx({ month: 11, phase: 'day' })).why).toBe('Out of its usual season in November (measured).');
});

/* Task 9: the score without the 'caught from the shore' part, for one chosen fish. */
test('rel ignores base', () => {
  SPECIES.forEach((sp) => {
    /* A made-up spot that suits the fish fully: its best kind, and deep water close in only if it wants it. */
    const type = (Object.keys(sp.kind) as ('rock' | 'harbour')[]).sort((a, b) => sp.kind[b] - sp.kind[a])[0];
    const spot: Spot = { ...SPOTS[0], type, d: sp.deep > 0 ? [100, 200, 400] : [1000, 2000, 3000] } as Spot;
    const month = sp.season.indexOf(Math.max(...sp.season)) + 1;
    const phase = PHASES.slice().sort((a, b) => sp.time[b] - sp.time[a])[0];
    const r = scoreFor(sp, spot, cx({ month, phase, eff: (sp.wave[0] + sp.wave[1]) / 2, moving: true, anom: 0 }));
    expect(r.fit.depth * r.fit.kind, sp.id + ' fit').toBe(1);
    expect(r.rel, sp.id).toBeGreaterThanOrEqual(95);
    expect(r.rel, sp.id).toBeGreaterThanOrEqual(r.score);
  });
});
test('rel is capped at 15 when Unsafe', () => {
  SPECIES.forEach((sp) => expect(scoreFor(sp, P('ponta'), cx({ danger: true, month: 11, phase: 'day' })).rel, sp.id).toBeLessThanOrEqual(15));
});
test('species ranking unchanged: rankAt orders by score, not rel', () => {
  const rk = rankAt(SPOTS[0], calmCond(), when24);
  expect(rk.map((x) => x.r.score)).toEqual(rk.map((x) => x.r.score).slice().sort((a, b) => b - a));
  /* The rel order differs, so the ranking really is by score. */
  expect(rk.map((x) => x.r.rel)).not.toEqual(rk.map((x) => x.r.rel).slice().sort((a, b) => b - a));
});
test('no forecast: rel is the season alone', () => {
  const when = whenAt(Date.UTC(2026, 6, 15, 10));
  const c = spotCond(SPOTS[0], 0, when, { source: 'live', live: null, manual: null, warnings: [], gps: null });
  rankAt(SPOTS[0], c, when).forEach((x) => expect(x.r.rel, x.sp.id).toBe(Math.round(100 * x.sp.season[6])));
});

test('seasonAt: anchored on the 15th, interpolated between months, continuous over the year end', () => {
  for (const sp of SPECIES) {
    for (let m = 1; m <= 12; m++) expect(seasonAt(sp, 2026, m, 15), sp.id + m).toBe(sp.season[m - 1]);
    expect(Math.abs(seasonAt(sp, 2026, 12, 31) - seasonAt(sp, 2027, 1, 1)), sp.id).toBeLessThan(0.02);
  }
  const aj = S('amberjack');
  expect(Math.abs(seasonAt(aj, 2026, 6, 30) - (aj.season[5] + aj.season[6]) / 2)).toBeLessThan(0.03);
  expect(seasonAt(aj, 2024, 2, 29)).toBeGreaterThan(0);
});

test('ctxFor sets y and day from when, and scoreFor uses the dated season', () => {
  const when = whenAt(Date.UTC(2026, 10, 24, 10));
  const c = spotCond(SPOTS[0], 0, when, { source: 'live', live: null, manual: null, warnings: [], gps: null });
  expect(c.rating).toBeNull();
  const k = ctxFor(when, { ...c, raw: { sst: 18 }, eff: 0.8, phase: 'day', rating: { level: 0 }, sun: { rise: 7, set: 17 }, tide: null } as unknown as RatedCond);
  expect(k.y).toBe(when.y);
  expect(k.day).toBe(when.d);
  const sp = S('amberjack');
  const dated = scoreFor(sp, P('ponta'), { ...k, month: 11, day: 30 });
  const monthly = scoreFor(sp, P('ponta'), { ...k, month: 11, day: undefined });
  expect(dated.f!.season).toBeCloseTo(seasonAt(sp, when.y, 11, 30), 10);
  expect(monthly.f!.season).toBe(sp.season[10]);
});

test('tide adjustment follows the flow, and a null tide scores as moving', () => {
  const sargo = S('sargo'), spot = SPOTS[0];
  expect(scoreFor(sargo, spot, cx({ flow: 0.5 })).adj.tide).toBeCloseTo(-0.0075, 10);
  expect(scoreFor(sargo, spot, cx({ flow: 1 })).adj.tide).toBeCloseTo(0, 10);
  expect(scoreFor(sargo, spot, cx({ flow: 0 })).adj.tide).toBeCloseTo(-0.015, 10);
  expect(scoreFor(sargo, spot, cx({ moving: true })).adj.tide).toBeCloseTo(0, 10);
  expect(scoreFor(sargo, spot, cx({ moving: false })).adj.tide).toBeCloseTo(-0.015, 10);
  const { live } = fixtureLive('calm');
  const when = whenAt(Date.UTC(2026, 10, 24, 10));
  const c = spotCond(SPOTS[0], 0, when, { source: 'live', live, manual: null, warnings: [], gps: null }) as RatedCond;
  expect(ctxFor(when, { ...c, tide: null } as RatedCond).flow).toBe(1);
  const f = ctxFor(when, c).flow;
  expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThanOrEqual(1);
});
