import type { Tide } from './types';
import { localMidnight } from './time';

type TideCon = [string, number, number, number, number, number, number, number, number, string];
type Nodal = Record<string, [number, number]>;

/* TIDE START: tide for Horta computed from harmonic constants, valid for any year.
   Constants: TICON-4 (Hart-Davis, Dettmering and Seitz 2025, doi 10.17882/109129, CC BY 4.0), Horta gauge UHSLC 212a,
   amplitude in metres and Greenwich phase lag in degrees (UTC). The seasonal SA and SSA terms are left out and the mean level
   is 0.96 m above chart datum: that combination matched the Instituto Hidrográfico predictions for 2026 and 2027 to within
   a few minutes and a few centimetres (docs/research/conditions.md section 4.3).
   Each row: name, amplitude, phase, then the Doodson multipliers of T, s, h, p, p1, a constant in degrees, and the nodal family. */
const TIDE_Z0 = 0.96;
export const TIDE_CONS: TideCon[] = [['M2', 0.4137, 59.47, 2, -2, 2, 0, 0, 0, 'm2'], ['S2', 0.15267, 78.44, 2, 0, 0, 0, 0, 0, '1'], ['N2', 0.09125, 44.71, 2, -3, 2, 1, 0, 0, 'm2'], ['K2', 0.04247, 75.14, 2, 0, 2, 0, 0, 0, 'k2'], ['K1', 0.04155, 84.26, 1, 0, 1, 0, 0, -90, 'k1'], ['O1', 0.01993, 326.81, 1, -2, 1, 0, 0, 90, 'o1'], ['P1', 0.01277, 76.65, 1, 0, -1, 0, 0, 90, '1'], ['Q1', 0.00829, 247.74, 1, -3, 1, 1, 0, 90, 'o1'], ['MU2', 0.01835, 13.57, 2, -4, 4, 0, 0, 0, 'm2'], ['NU2', 0.01647, 45.05, 2, -3, 4, -1, 0, 0, 'm2'], ['2N2', 0.0136, 28.04, 2, -4, 2, 2, 0, 0, 'm2'], ['T2', 0.00968, 77.34, 2, 0, -1, 0, 1, 0, '1'], ['R2', 0.00364, 43.42, 2, 0, 1, 0, -1, 180, '1'], ['L2', 0.00851, 59.74, 2, -1, 2, -1, 0, 180, 'm2'], ['LAMBDA2', 0.00114, 78.51, 2, -1, 0, 1, 0, 180, 'm2'], ['MM', 0.00909, 279.25, 0, 1, 0, -1, 0, 0, 'mm'], ['MF', 0.00276, 317.21, 0, 2, 0, 0, 0, 0, 'mf'], ['MSF', 0.00043, 60.88, 0, 2, -2, 0, 0, 0, 'm2'], ['J1', 0.00104, 75.79, 1, 1, 1, -1, 0, -90, 'j1'], ['OO1', 0.00112, 205.43, 1, 2, 1, 0, 0, -90, 'oo1'], ['2Q1', 0.00222, 199.23, 1, -4, 1, 2, 0, 90, 'o1'], ['RHO1', 0.00144, 262.7, 1, -3, 3, -1, 0, 90, 'o1'], ['M4', 0.00516, 131.05, 4, -4, 4, 0, 0, 0, 'm4'], ['MS4', 0.00187, 184.62, 4, -2, 2, 0, 0, 0, 'm2'], ['MN4', 0.00262, 93.0, 4, -5, 4, 1, 0, 0, 'm4'], ['M3', 0.00313, 147.65, 3, -3, 3, 0, 0, 0, 'm3'], ['S1', 0.00273, 9.23, 1, 0, 0, 0, 0, 0, '1']];
const TIDE_D = Math.PI / 180;
function tideAstro(ms: number) {
  const Tc = (ms - 946728000000) / 864e5 / 36525, hrs = (((ms % 864e5) + 864e5) % 864e5) / 3600000;
  return { s: 218.3164477 + 481267.88123421 * Tc, h: 280.4664567 + 36000.76982779 * Tc, p: 83.3532465 + 4069.0137287 * Tc,
    N: 125.0445479 - 1934.1362891 * Tc, p1: 282.93768 + 1.71946 * Tc, T: 15 * hrs + 180 };
}
function tideNodal(N: number): Nodal {
  const n = N * TIDE_D, c1 = Math.cos(n), c2 = Math.cos(2 * n), c3 = Math.cos(3 * n), s1 = Math.sin(n), s2 = Math.sin(2 * n), s3 = Math.sin(3 * n);
  const fm2 = 1.0004 - 0.0373 * c1 + 0.0002 * c2, um2 = -2.14 * s1;
  return { '1': [1, 0], m2: [fm2, um2], m4: [fm2 * fm2, 2 * um2], m3: [Math.pow(fm2, 1.5), 1.5 * um2],
    k1: [1.0060 + 0.1150 * c1 - 0.0088 * c2 + 0.0006 * c3, -8.86 * s1 + 0.68 * s2 - 0.07 * s3],
    o1: [1.0089 + 0.1871 * c1 - 0.0147 * c2 + 0.0014 * c3, 10.80 * s1 - 1.34 * s2 + 0.19 * s3],
    k2: [1.0241 + 0.2863 * c1 + 0.0083 * c2 - 0.0015 * c3, -17.74 * s1 + 0.68 * s2 - 0.04 * s3],
    mm: [1.0 - 0.1300 * c1 + 0.0013 * c2, 0],
    mf: [1.0429 + 0.4135 * c1 - 0.004 * c2, -23.74 * s1 + 2.68 * s2 - 0.38 * s3],
    j1: [1.0129 + 0.1676 * c1 - 0.0170 * c2 + 0.0016 * c3, -12.94 * s1 + 1.34 * s2 - 0.19 * s3],
    oo1: [1.1027 + 0.6504 * c1 + 0.0317 * c2 - 0.0014 * c3, -36.68 * s1 + 4.02 * s2 - 0.57 * s3] };
}
/* Height above chart datum (m) and rate of change (m per hour) at a UTC time in ms. */
function tideCalc(ms: number): { h: number; r: number } {
  const a = tideAstro(ms), nod = tideNodal(a.N);
  let h = TIDE_Z0, r = 0;
  for (let i = 0; i < TIDE_CONS.length; i++) {
    const c = TIDE_CONS[i], fu = nod[c[9]];
    const arg = (c[3] * a.T + c[4] * a.s + c[5] * a.h + c[6] * a.p + c[7] * a.p1 + c[8] + fu[1] - c[2]) * TIDE_D;
    const sp = (c[3] * 15 + c[4] * 0.54901653 + c[5] * 0.04106864 + c[6] * 0.00464183 + c[7] * 0.00000196) * TIDE_D;
    h += fu[0] * c[1] * Math.cos(arg); r -= fu[0] * c[1] * sp * Math.sin(arg);
  }
  return { h, r };
}
function tideHeight(ms: number): number { return tideCalc(ms).h; }
/* High and low waters between two UTC times: { t, h, high }. */
export function tideExtremes(fromMs: number, toMs: number): { t: number; h: number; high: boolean }[] {
  const out: { t: number; h: number; high: boolean }[] = [], step = 600000;
  let prev = tideCalc(fromMs).r;
  for (let t = fromMs + step; t <= toMs; t += step) {
    const cur = tideCalc(t).r;
    if ((prev > 0) !== (cur > 0)) {
      let lo = t - step, hi = t;
      while (hi - lo > 1000) { const mid = (lo + hi) / 2; if ((tideCalc(mid).r > 0) === (prev > 0)) lo = mid; else hi = mid; }
      const tm = Math.round((lo + hi) / 2);
      out.push({ t: tm, h: tideHeight(tm), high: prev > 0 });
    }
    prev = cur;
  }
  return out;
}

/* Memo for tideAt, keyed on the exact m = utc - lag in ms, so a hit returns exactly what the unmemoised function
   would. Least recently used, at most TIDE_CACHE_MAX entries. Cached results are deep-frozen and shared, so callers
   must treat them as immutable (writes throw in strict mode). */
const TIDE_CACHE_MAX = 2048;
const tideCache = new Map<number, Tide | null>();
export function tideCacheSize(): number { return tideCache.size; }
function tideCompute(m: number, L: number): Tide | null {
  const ex = tideExtremes(m - 14 * 3600000, m + 26 * 3600000);
  let prev: { t: number; h: number; high: boolean } | null = null, nxt: { t: number; h: number; high: boolean } | null = null, i: number;
  for (i = 0; i < ex.length; i++) { if (ex[i].t <= m) prev = ex[i]; else if (!nxt) nxt = ex[i]; }
  if (!prev || !nxt) return null;
  const st = m - prev.t < 1800000 ? (prev.high ? 'high' : 'low') : (nxt.t - m <= 1800000 ? (nxt.high ? 'high' : 'low') : (nxt.high ? 'rising' : 'falling'));
  const next: Tide['next'] = { high: null, low: null };
  for (i = 0; i < ex.length; i++) {
    const k = ex[i].high ? 'high' : 'low';
    if (ex[i].t > m && !next[k]) next[k] = { t: ex[i].t + L, h: ex[i].h };
  }
  if (next.high) Object.freeze(next.high);
  if (next.low) Object.freeze(next.low);
  return Object.freeze({ state: st, next: Object.freeze(next), level: tideHeight(m), rate: tideCalc(m).r });
}
/* Tide at a spot: lag shifts Horta's curve later by that many minutes. */
export function tideAt(utc: number, lag: number): Tide | null {
  const L = (lag || 0) * 60000, m = utc - L;
  if (tideCache.has(m)) {
    const hit = tideCache.get(m) as Tide | null;
    tideCache.delete(m); tideCache.set(m, hit);
    return hit;
  }
  const r = tideCompute(m, L);
  tideCache.set(m, r);
  if (tideCache.size > TIDE_CACHE_MAX) tideCache.delete(tideCache.keys().next().value as number);
  return r;
}
/* TIDE END */

/** Highest high minus lowest low at Horta among the extremes within the local day y-m-d. */
export function tideRange(y: number, m: number, d: number): number {
  const ex = tideExtremes(localMidnight(y, m, d), localMidnight(y, m, d + 1));
  let hi = -Infinity, lo = Infinity;
  for (const e of ex) { if (e.h > hi) hi = e.h; if (e.h < lo) lo = e.h; }
  return hi > lo ? hi - lo : 0;
}
