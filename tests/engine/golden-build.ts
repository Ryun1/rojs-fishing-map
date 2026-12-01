/* Builds the golden captures from the current engine, in exactly the shape stored in tests/golden/*.json.
   The golden tests compare against the files; `npm run golden` (regolden.test.ts) rewrites the files from these. */
import { SPECIES, SPOTS } from '../../src/engine/data';
import { spotCond } from '../../src/engine/conditions';
import type { CondCtx, Live, RatedCond, Warning } from '../../src/engine/conditions';
import { ctxFor, scoreFor } from '../../src/engine/species';
import { dayTimeline, nextStretch, rankSpots, summary, weekData } from '../../src/engine/forecast';
import { bestTimes, bestTimesParts, summaryParts } from '../../src/engine/text';
import { whenAt } from '../../src/engine/time';
import { FIXTURES, FIXTURE_NAMES, TIMES, WARN, fixtureLive, liveFixture } from './fixtures';
import type { FixtureVals } from './fixtures';

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const iso = (u: number): string => new Date(u).toISOString().slice(0, 16) + 'Z';
const plain = (o: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(o));
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
/* textContent of the parts as the DOM would give it: concatenated with nothing between them. */
const text = (parts: string[]): string => norm(parts.join(''));
export const NOW = Date.UTC(2026, 10, 24, 9);

export function buildCondGolden(): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const name of FIXTURE_NAMES) {
    const { live, warnings } = fixtureLive(name);
    const ctx: CondCtx = { source: 'live', live, manual: null, warnings, gps: null };
    const g: Record<string, unknown> = {};
    for (const u of TIMES) {
      const when = whenAt(u);
      SPOTS.forEach((sp, i) => {
        const c = plain(spotCond(sp, i, when, ctx)) as { sun: { rise: number; set: number } };
        c.sun = { rise: r6(c.sun.rise), set: r6(c.sun.set) };
        g[iso(u) + '|' + sp.id] = c;
      });
    }
    out[name] = g;
  }
  return out;
}

export function buildScoreGolden(): Record<string, Record<string, { ctx: unknown; species: Record<string, unknown> }>> {
  const out: Record<string, Record<string, { ctx: unknown; species: Record<string, unknown> }>> = {};
  for (const name of FIXTURE_NAMES) {
    const { live, warnings } = fixtureLive(name);
    const ctx: CondCtx = { source: 'live', live, manual: null, warnings, gps: null };
    const g: Record<string, { ctx: unknown; species: Record<string, unknown> }> = {};
    for (const u of TIMES) {
      const when = whenAt(u);
      SPOTS.forEach((sp, i) => {
        const c = spotCond(sp, i, when, ctx) as RatedCond;
        const cs = ctxFor(when, c);
        const cc = plain(cs) as { sun: { rise: number; set: number } };
        cc.sun = { rise: r6(cc.sun.rise), set: r6(cc.sun.set) };
        const species: Record<string, unknown> = {};
        SPECIES.forEach((s) => { species[s.id] = plain(scoreFor(s, sp, cs)); });
        g[iso(u) + '|' + sp.id] = { ctx: cc, species };
      });
    }
    out[name] = g;
  }
  return out;
}

const live = (l: Live | null, warnings: Warning[] = []): CondCtx => ({ source: 'live', live: l, manual: null, warnings, gps: null });

/* The 9-day fixture behind weekData7 and nextStretch7: mid and mid_warn get rougher by 0.15 m a day. */
export function live9(name: string): Live {
  const v = name === 'mid_warn' ? FIXTURES.mid : FIXTURES[name];
  const rough = name === 'mid' || name === 'mid_warn';
  return liveFixture(Date.UTC(2026, 10, 23, 0), 216, (_s, h): FixtureVals => (rough ? { ...v, wave: 0.4 + 0.15 * Math.floor(h / 24) } : v));
}

export function buildForecastGolden(): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const name of FIXTURE_NAMES) {
    const { live: L, warnings } = fixtureLive(name), ctx = live(L, warnings);
    const rank: Record<string, unknown> = {}, day: Record<string, unknown> = {}, next: Record<string, string> = {};
    const sum: Record<string, string> = {}, best: Record<string, string> = {};
    for (const u of TIMES) for (const len of [1, 3, 6]) for (const fish of ['', 'sargo', 'veja']) {
      rank[iso(u) + '|' + len + '|' + fish] = rankSpots(u, len, fish, ctx).map((r) => ({ ...r, spot: r.spot.id, sp: r.sp ? r.sp.id : null }));
    }
    SPOTS.forEach((s, i) => {
      for (const fish of ['', 'barracuda']) day['2026-11-24|' + s.id + '|' + fish] = dayTimeline(s, i, 2026, 11, 24, fish, ctx);
    });
    for (const u of TIMES) SPOTS.forEach((s, i) => { next[iso(u) + '|' + s.id] = nextStretch(s, i, whenAt(u), ctx); });
    for (const u of TIMES) {
      const when = whenAt(u), conds = SPOTS.map((s, i) => spotCond(s, i, when, ctx));
      for (const fish of ['', 'sargo']) SPOTS.forEach((s, i) => {
        const key = iso(u) + '|' + s.id + '|' + fish;
        const sm = summary(when, conds, ctx, { followNow: false, fish, spot: i });
        sum[key] = text(summaryParts(sm, when, { followNow: false, manual: false, loading: false, live: true }));
        best[key] = text(bestTimesParts(bestTimes(when, s, i, fish, ctx, 3, NOW)));
      });
    }
    const ctx9 = live(live9(name), name === 'mid_warn' ? WARN : []), u7 = Date.UTC(2026, 10, 27, 10), next7: Record<string, string> = {};
    SPOTS.forEach((s, i) => { next7[iso(u7) + '|' + s.id] = nextStretch(s, i, whenAt(u7), ctx9); });
    out[name] = {
      rankSpots: rank, dayTimeline: day, nextStretch: next, weekData: weekData(ctx, NOW),
      summary: sum, besttimes: best, weekData7: weekData(ctx9, NOW), nextStretch7: next7,
    };
  }
  return out;
}
