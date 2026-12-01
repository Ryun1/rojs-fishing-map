import { SPECIES, SSTN } from './data';
import type { RatedCond, Cond } from './conditions';
import { clamp } from './geo';
import { MONTHS } from './time';
import type { Phase, Species, Spot, TideState, When } from './types';

/** What the species score needs to know about one spot at one moment. */
export type ScoreCtx = { y: number; day: number; month: number; anom: number | null; eff: number; phase: Phase; moving: boolean; flow: number; danger: boolean; sun: { rise: number; set: number } };
/** ScoreCtx as the scorer reads it (sun is not used). */
export type ScoreInput = Omit<ScoreCtx, 'sun' | 'y' | 'day' | 'flow'> & { sun?: ScoreCtx['sun']; y?: number; day?: number; flow?: number };
/** Tide rate (m/h) at which the tide counts as fully moving. */
export const FLOW_FULL = 0.2;

function daysIn(y: number, month: number): number {
  return new Date(Date.UTC(y, month, 0)).getUTCDate();
}

/** Season factor on a date: the monthly values sit on the 15th of each month and are interpolated linearly between (December wraps to January). */
export function seasonAt(sp: Species, y: number, month: number, d: number): number {
  const m = month - 1;
  if (d >= 15) {
    const f = (d - 15) / daysIn(y, month);
    return sp.season[m] + (sp.season[(m + 1) % 12] - sp.season[m]) * f;
  }
  const py = month === 1 ? y - 1 : y, pm = month === 1 ? 12 : month - 1;
  const n = daysIn(py, pm);
  const f = (d - 15 + n) / n;
  return sp.season[(m + 11) % 12] + (sp.season[m] - sp.season[(m + 11) % 12]) * f;
}

export type Fit = { depth: number; kind: number };
export type Adj = { temp: number; wave: number; tide: number };
export type Factors = { base: number; season: number; time: number; habitat: number; cond: number };
/** score: the whole product, to compare fish with each other. rel: the same without `base`, for when one fish is picked
    (how good the time and place are for that fish). Both are capped at 15 when the spot is Unsafe. */
export type Score = { score: number; rel: number; why: string; f: Factors; fit: Fit; adj: Adj; anom: number | null; capped: boolean };
/** A season-only score, used when there is no forecast. */
export type Unscored = { score: number; rel: number; why: string; f: null };
export type FactorRow = { key: string; label: string; value: number; evidence: string };

const band = (x: number, lo: number, hi: number, soft: number): number => {
  const d = x < lo ? lo - x : x > hi ? x - hi : 0;
  return clamp(1 - d / soft, 0, 1);
};

/** Normal sea temperature for a date (1991-2020); 31 December of a leap year uses day 365. */
export function sstNormal(y: number, month: number, d: number): number {
  const doy = Math.round((Date.UTC(y, month - 1, d) - Date.UTC(y, 0, 1)) / 86400000);
  return SSTN[Math.min(doy, SSTN.length - 1)];
}

/** How quickly deep water comes in: 1 when the 50 m depth is within 300 m, 0 from 1.5 km (or unknown, beyond 2 km). */
export function steepOf(spot: Spot): number {
  const d50 = spot.d ? spot.d[1] : null;
  return d50 == null ? 0 : clamp((1500 - d50) / 1200, 0, 1);
}

const PHASE_TEXT: Record<Phase, string> = { dawn: 'at dawn', dusk: 'at dusk', night: 'after dark', day: 'in full daylight' };

/** Species score: shore catch rate x season x time of day x fit to the spot x a small conditions adjustment. */
export function scoreFor(sp: Species, spot: Spot, c: ScoreInput): Score {
  const steep = steepOf(spot);
  const fit: Fit = { depth: sp.deep >= 0 ? 1 - sp.deep * (1 - steep) : 1 + sp.deep * steep, kind: sp.kind[spot.type as 'rock' | 'harbour'] };
  const a = c.anom;
  const adj: Adj = {
    /* Fades in from 0.5 °C off normal: no step at the threshold, full strength (0.1 x warm) from 2.5 °C. */
    temp: a == null ? 0 : sp.warm * 0.05 * Math.sign(a) * clamp(Math.abs(a) - 0.5, 0, 2),
    wave: 0.1 * (band(c.eff, sp.wave[0], sp.wave[1], sp.wave[2]) - 1),
    tide: 0.05 * (sp.tide.slack + (sp.tide.move - sp.tide.slack) * (c.flow ?? (c.moving ? 1 : 0)) - 1)
  };
  const f: Factors = {
    base: sp.base,
    season: c.day == null ? sp.season[c.month - 1] : seasonAt(sp, c.y ?? 2001, c.month, c.day),
    time: sp.time[c.phase],
    habitat: fit.depth * fit.kind,
    cond: 1 + adj.temp + adj.wave + adj.tide
  };
  let score = clamp(Math.round(100 * f.base * f.season * f.time * f.habitat * f.cond), 0, 100);
  let rel = clamp(Math.round(100 * f.season * f.time * f.habitat * f.cond), 0, 100);
  if (c.danger) { score = Math.min(score, 15); rel = Math.min(rel, 15); }
  return { score, rel, why: whyOf(sp, spot, c, f, fit, adj), f, fit, adj, anom: a == null ? null : a, capped: !!c.danger };
}

type PartKey = 'season' | 'time' | 'habitat' | 'base' | 'cond';

/** The one-line reason: the weakest part of the score, with how solid the evidence for it is. */
function whyOf(sp: Species, spot: Spot, c: ScoreInput, f: Factors, fit: Fit, adj: Adj): string {
  const lim: Record<PartKey, number> = { season: 0.75, time: 0.75, habitat: 0.75, base: 0.5, cond: 0.95 };
  let worst: PartKey | null = null;
  (['season', 'time', 'habitat', 'base', 'cond'] as PartKey[]).forEach((k) => {
    if (f[k] < lim[k] && (worst === null || f[k] < f[worst])) worst = k;
  });
  /* Several parts just above their limits still multiply to a middling score: then name the weakest part anyway. */
  if (worst === null && f.base * f.season * f.time * f.habitat * f.cond < 0.7) {
    (['season', 'time', 'habitat', 'base'] as PartKey[]).forEach((k) => { if (worst === null || f[k] < f[worst]) worst = k; });
  }
  /* Resident fish (season never below 0.4: sargo, veja, moray and the other reef fish) are here all year, just quieter in some months. */
  if (worst === 'season') return (Math.min(...sp.season) >= 0.4 ? 'Here all year, but quieter in ' : 'Out of its usual season in ') + MONTHS[c.month - 1] + ' (' + (sp.ev.season || 'measured') + ').';
  if (worst === 'time') return (f.time === 0 ? 'Does not feed ' : 'Weaker ') + PHASE_TEXT[c.phase] + ' (' + sp.ev.time + ').';
  if (worst === 'habitat') {
    if (fit.depth < fit.kind) return sp.deep > 0 ? 'Prefers deep water close in; it is shallow here (estimated).' : 'Prefers a shallow rocky shelf; it gets deep quickly here (estimated).';
    return spot.type === 'harbour' ? 'A harbour spot suits it less than open rock (estimated).' : 'Open rock suits it less than a harbour (estimated).';
  }
  if (worst === 'base') return 'Seldom caught from the shore (estimated).';
  if (worst === 'cond') {
    /* The temperature only counts as a reason once the sea is 0.5 °C or more off normal, where it starts to adjust. */
    const ks: (keyof Adj)[] = Math.abs(c.anom ?? 0) >= 0.5 ? ['temp', 'wave', 'tide'] : ['wave', 'tide'];
    const k = ks.sort((x, y) => adj[x] - adj[y])[0];
    if (k === 'temp') {
      const an = c.anom ?? 0;
      return 'Sea ' + Math.abs(an).toFixed(1) + ' °C ' + (an < 0 ? 'cooler' : 'warmer') + ' than normal for the date (estimated).';
    }
    if (k === 'wave') return (c.eff > sp.wave[1] ? 'Too rough here at ' + c.eff.toFixed(1) + ' m effective, it prefers up to ' + sp.wave[1] + ' m' : 'Too calm here, it prefers at least ' + sp.wave[0] + ' m') + ' (angler lore).';
    return 'Slack or slow tide, it prefers moving water (angler lore).';
  }
  return 'In season, at a good time of day and a good spot for it.';
}

/** Fish likelihood words and classes: deliberately not Good/Fair/Poor, which belong to fishability. */
export function labelOf(s: number): ['lk0' | 'lk1' | 'lk2', 'Unlikely' | 'Possible' | 'Likely'] {
  return s >= 70 ? ['lk2', 'Likely'] : s >= 45 ? ['lk1', 'Possible'] : ['lk0', 'Unlikely'];
}

export function seasonLevel(v: number): ['Peak' | 'High' | 'Medium' | 'Low', 'lk0' | 'lk1' | 'lk2'] {
  return v >= 0.85 ? ['Peak', 'lk2'] : v >= 0.6 ? ['High', 'lk2'] : v >= 0.35 ? ['Medium', 'lk1'] : ['Low', 'lk0'];
}

export function peakText(sp: Species): string {
  const top = Math.max(...sp.season), on = sp.season.map((v) => v >= top - 0.05);
  const ab = (k: number): string => MONTHS[k].slice(0, 3);
  if (on.every(Boolean)) return sp.ev.season === 'estimated' ? 'No season data, a flat guess' : 'Same all year';
  const starts: number[] = [];
  on.forEach((x, k) => { if (x && !on[(k + 11) % 12]) starts.push(k); });
  if (starts.length !== 1) return 'Peaks ' + on.map((x, k) => (x ? ab(k) : null)).filter(Boolean).join(', ');
  const a = starts[0];
  let b = a;
  while (on[(b + 1) % 12] && (b + 1) % 12 !== a) b = (b + 1) % 12;
  return 'Peaks ' + (a === b ? ab(a) : ab(a) + '–' + ab(b));
}

/** Scoring context for a spot at a moment. `tideOverride` replaces the forecast tide state (what-if mode). */
export function ctxFor(when: When, cc: RatedCond, tideOverride?: TideState | null): ScoreCtx {
  const tideState: TideState = tideOverride ? tideOverride : cc.tide ? cc.tide.state : 'rising';
  const sst = cc.raw.sst;
  return {
    y: when.y,
    day: when.d,
    month: when.month,
    anom: sst == null || Number.isNaN(sst) ? null : Math.round((sst - sstNormal(when.y, when.month, when.d)) * 10) / 10,
    eff: cc.eff,
    phase: cc.phase,
    moving: tideState === 'rising' || tideState === 'falling',
    flow: tideOverride ? (tideOverride === 'rising' || tideOverride === 'falling' ? 1 : 0) : cc.tide ? clamp(Math.abs(cc.tide.rate) / FLOW_FULL, 0, 1) : 1,
    danger: cc.rating.level === 3,
    sun: cc.sun
  };
}

/** Mean of the n largest scores (all of them when fewer; 0 for none): how good a spot is for "any fish". */
export function topMean(scores: number[], n = 3): number {
  const t = scores.slice().sort((a, b) => b - a).slice(0, n);
  return t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0;
}

/** Species ranked at one spot and moment; with no forecast, by season alone (f is then null). */
export function rankAt(spot: Spot, c: Cond, when: When, tideOverride?: TideState | null): { sp: Species; r: Score | Unscored }[] {
  if (!c.rating) {
    return SPECIES.map((sp) => {
      const se = seasonAt(sp, when.y, when.month, when.d);
      return { sp, r: { score: Math.round(sp.base * se * 100), rel: Math.round(100 * se), why: '', f: null } as Score | Unscored };
    })
      .sort((a, b) => b.r.score - a.r.score || a.sp.name.localeCompare(b.sp.name));
  }
  const cx = ctxFor(when, c as RatedCond, tideOverride);
  return SPECIES.map((sp) => ({ sp, r: scoreFor(sp, spot, cx) as Score | Unscored })).sort((a, b) => b.r.score - a.r.score);
}

const FACTORS: [keyof Factors, string, string | null][] = [
  ['base', 'Caught from the shore', 'estimated'], ['season', 'Season', 'measured'], ['time', 'Time of day', null], ['habitat', 'This spot', 'estimated'], ['cond', 'Conditions', 'mixed']
];

/** The rows behind the score breakdown. `value` is a 0-100 part, except Conditions: the summed adjustment in points. Empty without a forecast. */
export function factorRows(r: Score | Unscored, _month: number, sp: Species): FactorRow[] {
  if (!r.f) return [];
  const s = r as Score;
  return FACTORS.map(([key, label, ev]) => ({
    key,
    label,
    evidence: (key === 'season' && sp.ev.season) || ev || sp.ev.time,
    value: key === 'cond' ? (['temp', 'wave', 'tide'] as (keyof Adj)[]).reduce((t, k) => t + Math.round(s.adj[k] * 100), 0) : Math.round(s.f[key] * 100)
  }));
}

/** A whole number with its sign, using a real minus sign: "+3", "−2", "0". */
export function signed(n: number): string {
  return n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
}

/** Sea temperature against its 1991-2020 normal for the date, in words. */
export function anomText(a: number | null | undefined): string {
  if (a == null) return 'temperature unknown';
  return Math.abs(a) < 0.5 ? 'about normal for the date' : Math.abs(a).toFixed(1) + ' °C ' + (a > 0 ? 'warmer' : 'cooler') + ' than normal';
}
