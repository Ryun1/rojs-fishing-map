import { SPECIES, SPOTS } from './data';
import { LEVELS, spotCond } from './conditions';
import type { Cond, CondCtx, RatedCond } from './conditions';
import { ctxFor, rankAt, scoreFor, topMean } from './species';
import { azParts, hmLocal, localMidnight, pad, whenAt } from './time';
import type { Species, Spot, Tide, TideState, When } from './types';

/* Every optional `tideOverride` below is the tide state picked by hand in what-if mode (legacy: state.tideAuto off);
   null or omitted uses the predicted tide. */

/** Worst fishability and best fish score over a window at one spot. */
export type WindowResult = {
  level: number | null;
  worstWhy: string | null;
  samples: number;
  missing: number;
  score: number | null;
  sp: Species | null;
  at: number | null;
  /** Mean over the rated cells of LEVEL_W[level] x the cell's fish score (the picked fish's rel, or the mean of the three best fish); an Unsafe cell counts 0. null with no rated cell. */
  value: number | null;
};
export type RankedSpot = WindowResult & { spot: Spot; i: number };

/** One half hour of a local day. level and score are null with no forecast; score is null with no fish picked. */
export type Cell = { utc: number; t: number; level: number | null; score: number | null };

const HALF = 1800000;
/** Weight of each fishability level (Good, Fair, Poor, Unsafe) in a window's value. */
const LEVEL_W = [1, 0.75, 0.4, 0];
const speciesById = (id: string): Species | undefined => SPECIES.filter((x) => x.id === id)[0];

/* Every half hour from fromUtc, end exclusive. */
function windowSamples(fromUtc: number, hours: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < hours * 2; k++) out.push(fromUtc + k * HALF);
  return out;
}

/* Legacy noForecast: with the engine's rawFor, a Cond has a forecast exactly when it has a rating. */
const rated = (c: Cond): c is RatedCond => !!c.raw && !!c.rating;

export function spotWindow(spot: Spot, i: number, fromUtc: number, hours: number, fishId: string, ctx: CondCtx, tideOverride?: TideState | null): WindowResult {
  const samples = windowSamples(fromUtc, hours);
  const res: WindowResult = { level: null, worstWhy: null, samples: samples.length, missing: 0, score: null, sp: null, at: null, value: null };
  let sum = 0, n = 0;
  const pool = fishId ? SPECIES.filter((sp) => sp.id === fishId) : SPECIES;
  let firstWhy: string | null = null;
  samples.forEach((utc) => {
    const w = whenAt(utc), c = spotCond(spot, i, w, ctx);
    if (!rated(c)) { res.missing++; return; }
    const lv = c.rating.level;
    if (res.level === null || lv > res.level) { res.level = lv; firstWhy = c.rating.why[0] || null; }
    n++;
    if (lv === 3) return;
    const cx = ctxFor(w, c, tideOverride), cell: number[] = [];
    pool.forEach((sp) => {
      const r = scoreFor(sp, spot, cx), sc = fishId ? r.rel : r.score;
      cell.push(sc);
      if (res.score === null || sc > res.score) { res.score = sc; res.sp = sp; res.at = utc; }
    });
    sum += LEVEL_W[lv] * (fishId ? cell[0] : topMean(cell));
  });
  res.value = n ? sum / n : null;
  res.worstWhy = res.level !== null && res.level >= 1 ? firstWhy : null;
  return res;
}

/** Order for the spot list: spots with no Unsafe half hour first, by window value; then spots with any Unsafe half hour
    (by value); then spots with no forecast. Equal values put the safer worst level first, then go by name. */
export function compareRanked(a: WindowResult & { spot: Spot }, b: WindowResult & { spot: Spot }): number {
  const grp = (x: WindowResult) => (x.level === null ? 2 : x.level === 3 ? 1 : 0);
  const ga = grp(a), gb = grp(b);
  if (ga !== gb) return ga - gb;
  const va = a.value === null ? -1 : a.value, vb = b.value === null ? -1 : b.value;
  return vb - va || (a.level ?? 9) - (b.level ?? 9) || a.spot.name.localeCompare(b.spot.name);
}

/** Every spot for a window: by window value (no Unsafe half hour first), then spots with an Unsafe half hour, then spots with no forecast. */
export function rankSpots(fromUtc: number, hours: number, fishId: string, ctx: CondCtx, tideOverride?: TideState | null): RankedSpot[] {
  return SPOTS.map((s, i): RankedSpot => ({ ...spotWindow(s, i, fromUtc, hours, fishId, ctx, tideOverride), spot: s, i }))
    .sort(compareRanked);
}

/** Fishability (and the fish's score) for each half hour of a local day: 46, 48 or 50 cells. `rel` (the default) gives
    the fish's score without its 'caught from the shore' part, for a fish the user picked; false gives the shared score
    that compares fish (the spot screen's default top fish). */
export function dayTimeline(spot: Spot, i: number, y: number, month: number, d: number, fishId: string, ctx: CondCtx, tideOverride?: TideState | null, rel = true): Cell[] {
  const start = localMidnight(y, month, d), end = localMidnight(y, month, d + 1), out: Cell[] = [];
  const sp = fishId ? speciesById(fishId) : undefined;
  for (let utc = start; utc < end; utc += HALF) {
    const w = whenAt(utc), c = spotCond(spot, i, w, ctx), cell: Cell = { utc, t: w.t, level: null, score: null };
    if (rated(c)) {
      cell.level = c.rating.level;
      if (sp) { const r = scoreFor(sp, spot, ctxFor(w, c, tideOverride)); cell.score = rel ? r.rel : r.score; }
    }
    out.push(cell);
  }
  return out;
}

/** "All day" when a stretch covers every cell, else local "HH:MM–HH:MM". */
export function rangeText(tl: Cell[], a: number, b: number): string {
  return a === 0 && b === tl.length - 1 ? 'All day' : hmLocal(tl[a].utc) + '–' + hmLocal(tl[b].utc + HALF);
}

/** A run of cells [from, to] (inclusive indices) and its fishability level. */
export type Stretch = { from: number; to: number; level: number; label: string };

/** Consecutive half hours at the same fishability level, as legacy renderBest lists them. */
export function stretches(tl: Cell[]): Stretch[] {
  const out: Stretch[] = [];
  tl.forEach((c, n) => {
    if (c.level === null) return;
    const last = out[out.length - 1];
    if (last && last.level === c.level && last.to === n - 1) last.to = n; else out.push({ from: n, to: n, level: c.level, label: '' });
  });
  out.forEach((s) => { s.label = rangeText(tl, s.from, s.to); });
  return out;
}

export type FishRun = Stretch & { peak: number };
/** The picked fish through the day: `sc` per cell (0 when unrated or Unsafe), up to three best windows in time order,
    or `flat` (the lowest and highest score) when the score barely moves all day and no window stands out. */
export type FishWindows = { sp: Species; sc: number[]; top: FishRun[]; flat: { lo: number; hi: number } | null };

export function fishWindows(tl: Cell[], fishId: string): FishWindows | null {
  const sp = speciesById(fishId);
  if (!sp) return null;
  const N = tl.length, sc = tl.map((c) => (c.score === null || c.level === 3 ? 0 : c.score));
  const mx = Math.max(...sc), thr = Math.max(55, mx - 10), runs: { a: number; b: number }[] = [];
  let cur: { a: number; b: number } | null = null;
  for (let k = 0; k < N; k++) {
    if (sc[k] >= thr) { if (cur && k - cur.b <= 2) cur.b = k; else { cur = { a: k, b: k }; runs.push(cur); } }
  }
  const full: FishRun[] = runs.map((r) => ({
    from: r.a, to: r.b, label: rangeText(tl, r.a, r.b),
    peak: Math.max(...sc.slice(r.a, r.b + 1)),
    level: Math.max(...tl.slice(r.a, r.b + 1).map((c) => c.level as number))
  }));
  const top = full.slice().sort((x, y) => y.peak - x.peak).slice(0, 3).sort((x, y) => x.from - y.from);
  if (!full.some((r) => r.to - r.from + 1 >= 40)) return { sp, sc, top, flat: null };
  /* A run of 40 or more scored cells exists, so `vals` is never empty here. */
  const vals = tl.filter((c) => c.level !== null && c.level !== 3 && c.score !== null).map((c) => c.score as number);
  return { sp, sc, top: [], flat: { lo: Math.min(...vals), hi: Math.max(...vals) } };
}

/** The next stretch of Good (else Fair) hours at a spot from the chosen time to midnight, in words. */
export function nextStretch(spot: Spot, i: number, when: When, ctx: CondCtx): string {
  const tl = dayTimeline(spot, i, when.y, when.month, when.d, '', ctx);
  let from = 0;
  while (from < tl.length && tl[from].utc + HALF <= when.utc) from++;
  for (let lv = 0; lv <= 1; lv++) {
    for (let a = from; a < tl.length; a++) {
      if (tl[a].level !== lv) continue;
      let b = a;
      while (b + 1 < tl.length && tl[b + 1].level === lv) b++;
      const end = hmLocal(tl[b].utc + HALF), to = end === '00:00' ? 'midnight' : end;
      return LEVELS[lv] + (a === from ? ' until ' + to : ' from ' + hmLocal(tl[a].utc) + ' to ' + to);
    }
  }
  return 'No Good or Fair hours left on this day';
}

/* ---------- This week ---------- */
/** Morning, afternoon and evening: [from hour, to hour, name], local time. */
export const SLOTS: [number, number, string][] = [[6, 12, 'morning'], [12, 18, 'afternoon'], [18, 22, 'evening']];
/** One local day of the week view. row[spot][slot] is the worst hourly level in that slot, or null if any hour has no forecast. */
export type WeekDay = { y: number; m: number; d: number; date: string; k: number; row: (number | null)[][];
  /** How far ahead local noon of this day is from the forecast run: 0 up to 48 h, 1 up to 96 h, 2 beyond. */ conf: 0 | 1 | 2 };

/** Forecast-age confidence: 0 within 48 h of the forecast run, 1 within 96 h, 2 beyond; 0 when there is no run (own values). */
export function leadConf(utc: number, liveAt: number | null): 0 | 1 | 2 {
  if (liveAt === null) return 0;
  const h = (utc - liveAt) / 3600000;
  return h <= 48 ? 0 : h <= 96 ? 1 : 2;
}

/* Module-level memo for weekData (the one mutable cache besides tide's): the week view is asked for on every render
   but only changes with the forecast, the warnings, the local day or the GPS position. `live` is also compared by
   identity, as legacy does, so a new forecast object with the same `at` is recomputed. */
let weekCache: { key: string | null; live: CondCtx['live']; days: WeekDay[] } = { key: null, live: null, days: [] };

/* The 7 local dates from the local day of nowMs. */
function weekDates(nowMs: number): { y: number; m: number; d: number; k: number }[] {
  const tp = azParts(new Date(nowMs)), out: { y: number; m: number; d: number; k: number }[] = [];
  for (let k = 0; k < 7; k++) {
    const dt = new Date(Date.UTC(tp.year, tp.month - 1, tp.day + k));
    out.push({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), k });
  }
  return out;
}
const isoDate = (y: number, m: number, d: number): string => y + '-' + pad(m) + '-' + pad(d);

export function weekData(ctx: CondCtx, nowMs: number): WeekDay[] {
  const tp = azParts(new Date(nowMs)), w = ctx.warnings || [], g = ctx.gps;
  const key = (ctx.live ? ctx.live.at : '') + '|' + ctx.source + '|' + w.map((x) => x.startTime + x.awarenessLevelID).join() + '|' +
    tp.year + tp.month + tp.day + '|' + (g ? g.lat.toFixed(2) + g.lon.toFixed(2) : '');
  if (weekCache.key === key && weekCache.live === ctx.live) return weekCache.days;
  const days = weekDates(nowMs).map(({ y, m, d, k }): WeekDay => {
    const mid = localMidnight(y, m, d);
    const conf = leadConf(mid + 12 * 3600000, ctx.source === 'manual' || !ctx.live ? null : ctx.live.at);
    return { y, m, d, date: isoDate(y, m, d), k, conf, row: SPOTS.map((s, i) => SLOTS.map((sl) => {
      let worst = -1;
      for (let h = sl[0]; h < sl[1]; h++) {
        const c = spotCond(s, i, whenAt(mid + h * 3600000), ctx, { noTide: true });
        if (!c.rating) return null;
        worst = Math.max(worst, c.rating.level);
      }
      return worst;
    })) };
  });
  weekCache = { key, live: ctx.live, days };
  return days;
}

/* ---------- Summary: the answer first ---------- */
export type SummaryOpts = { followNow: boolean; fish: string; spot: number; tideOverride?: TideState | null };
export type Summary =
  /** Nothing is rated: the chosen spot's tide and the two fish most in season stand in. */
  | { kind: 'none'; chosen: Spot; tide: Tide | null; inSeason: Species[]; end: When | null }
  /** Every rated spot is Unsafe; why is the best spot's first reason. */
  | { kind: 'unsafe'; why: string | null }
  /** top is the picked fish (picked) or the top fish there; rest is nextStretch at the best spot. */
  | { kind: 'best'; spot: Spot; i: number; level: number; top: { sp: Species; score: number }; picked: boolean; rest: string; why: string | null;
      isChosen: boolean; chosen: { spot: Spot; level: number } | null };

/** Order for the best spot: safest level, then key (the picked fish's rel, or the mean of the top three scores), then the chosen spot. */
export function compareSpots(a: { lv: number; key: number; i: number }, b: { lv: number; key: number; i: number }, chosen: number): number {
  return a.lv - b.lv || b.key - a.key || (a.i === chosen ? -1 : b.i === chosen ? 1 : 0);
}

/** The best spot right now (safest, then best fish score, then the chosen spot), the data behind legacy renderSummary. */
export function summary(when: When, conds: Cond[], ctx: CondCtx, o: SummaryOpts): Summary {
  const idx = o.spot;
  const ok = conds.map((c, i) => ({ c, i })).filter((x): x is { c: RatedCond; i: number } => !!x.c.rating);
  if (!ok.length) {
    const t = ctx.live && ctx.live.m[0] && ctx.live.m[0].time;
    return {
      kind: 'none', chosen: SPOTS[idx], tide: conds[idx].tide,
      inSeason: SPECIES.slice().sort((a, b) => b.season[when.month - 1] - a.season[when.month - 1]).slice(0, 2),
      end: t && t.length ? whenAt(t[t.length - 1] * 1000) : null
    };
  }
  const tops = ok.map((x) => {
    const rows = rankAt(SPOTS[x.i], x.c, when, o.tideOverride), top = o.fish ? rows.filter((r) => r.sp.id === o.fish)[0] : rows[0];
    return { i: x.i, lv: x.c.rating.level, top, sc: o.fish ? top.r.rel : top.r.score, key: o.fish ? top.r.rel : topMean(rows.map((r) => r.r.score)), why: x.c.rating.why[0] };
  }).sort((a, b) => compareSpots(a, b, idx));
  const b = tops[0], s = SPOTS[b.i];
  if (b.lv === 3) return { kind: 'unsafe', why: b.why || null };
  const cr = conds[idx].rating;
  return {
    kind: 'best', spot: s, i: b.i, level: b.lv, top: { sp: b.top.sp, score: b.sc }, picked: !!o.fish, rest: nextStretch(s, b.i, when, ctx), why: b.why || null,
    isChosen: b.i === idx, chosen: b.i !== idx && cr ? { spot: SPOTS[idx], level: cr.level } : null
  };
}

export type FishBest = { sp: Species; spot: Spot | null; i: number | null; level: number | null; score: number | null };
/** Best spot for each fish among the spots rated Good or Fair at the chosen time, best score first. */
export function bestPerFish(conds: Cond[], when: When, tideOverride?: TideState | null): FishBest[] {
  const ok = conds.map((c, i) => ({ c, i })).filter((x): x is { c: RatedCond; i: number } => !!x.c.rating && x.c.rating.level <= 1);
  return SPECIES.map((sp): FishBest => {
    let best: { sc: number; i: number; lv: number } | null = null;
    ok.forEach((x) => {
      const sc = scoreFor(sp, SPOTS[x.i], ctxFor(when, x.c, tideOverride)).score;
      if (!best || sc > best.sc) best = { sc, i: x.i, lv: x.c.rating.level };
    });
    const bb = best as { sc: number; i: number; lv: number } | null;
    return bb ? { sp, spot: SPOTS[bb.i], i: bb.i, level: bb.lv, score: bb.sc } : { sp, spot: null, i: null, level: null, score: null };
  }).sort((a, b) => (b.score === null ? -1 : b.score) - (a.score === null ? -1 : a.score));
}

/* ---------- Each fish's best week (new) ---------- */
export type FishDay = {
  date: string;
  /** True when the forecast covers any spot in any half hour of the day's 05:00 to 23:00 (even if none is rated Good or Fair). */
  covered: boolean;
  /** False only for today once every one of its half hours from 05:00 to 23:00 is over. */
  remaining: boolean;
  best: { spot: Spot; utc: number; score: number; level: number } | null;
};

/** For each of the 7 local days from nowMs: the best score for the fish at any spot in any half hour from 05:00 to
    23:00 local (cells starting 05:00 to 22:30) that has a forecast and is rated Good or Fair (not Poor or Unsafe). Half hours that are over by nowMs
    are left out (the one in progress counts). Ties keep the earlier spot, then time. */
export function fishWeek(fishId: string, ctx: CondCtx, nowMs: number, tideOverride?: TideState | null): FishDay[] {
  const sp = speciesById(fishId);
  return weekDates(nowMs).map(({ y, m, d }): FishDay => {
    const out: FishDay = { date: isoDate(y, m, d), covered: false, remaining: false, best: null };
    const whens: When[] = [];
    for (let utc = localMidnight(y, m, d), end = localMidnight(y, m, d + 1); utc < end; utc += HALF) {
      const w = whenAt(utc);
      if (w.t >= 300 && w.t < 1380) whens.push(w);
    }
    out.remaining = whens.some((w) => w.utc + HALF > nowMs);
    SPOTS.forEach((s, i) => whens.forEach((w) => {
      const c = spotCond(s, i, w, ctx);
      if (!rated(c)) return;
      out.covered = true;
      if (!sp || c.rating.level >= 2 || w.utc + HALF <= nowMs) return;
      const sc = scoreFor(sp, s, ctxFor(w, c, tideOverride)).rel;
      if (!out.best || sc > out.best.score) out.best = { spot: s, utc: w.utc, score: sc, level: c.rating.level };
    }));
    return out;
  });
}
