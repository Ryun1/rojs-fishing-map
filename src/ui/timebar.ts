/* Pure helpers behind the time bar: the week's dates, the half hours of a local day, keys, Dawn and Dusk, and labels. */
import type { CondCtx } from '../engine/conditions';
import { SPOTS } from '../engine/data';
import { dayTimeline, type WeekDay } from '../engine/forecast';
import { LEVELS } from '../engine/rating';
import { sunTimes } from '../engine/sky';
import { azParts, DAYS, hm, hmLocal, localMidnight, MONTHS, pad, whenAt, whenLocal } from '../engine/time';
import type { LatLon, TideState } from '../engine/types';

export const HALF = 1800000;

export type LocalDate = { y: number; m: number; d: number; date: string };

const isoDate = (y: number, m: number, d: number): string => y + '-' + pad(m) + '-' + pad(d);

/** The seven local (Azores) dates from the day holding nowMs. */
export function weekDates(nowMs: number): LocalDate[] {
  const p = azParts(new Date(nowMs)), out: LocalDate[] = [];
  for (let k = 0; k < 7; k++) {
    const dt = new Date(Date.UTC(p.year, p.month - 1, p.day + k));
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    out.push({ y, m, d, date: isoDate(y, m, d) });
  }
  return out;
}

export const weekday = (y: number, m: number, d: number): string => DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
export const monthShort = (m: number): string => MONTHS[m - 1].slice(0, 3);

/** "Tue 24 Nov". */
export function dayLabel(x: { y: number; m: number; d: number }): string {
  return weekday(x.y, x.m, x.d) + ' ' + x.d + ' ' + monthShort(x.m);
}

/** The chosen window in words: "Tue 24 Nov · 11:00–14:00". */
export function windowText(utc: number, len: number): string {
  const w = whenAt(utc);
  return dayLabel({ y: w.y, m: w.month, d: w.d }) + ' · ' + hmLocal(utc) + '–' + hmLocal(utc + len * 3600000);
}

/** Every half hour of a local day, as UTC ms: 48, or 46 and 50 on the days the clocks change. */
export function halfHours(y: number, m: number, d: number): { utc: number }[] {
  const start = localMidnight(y, m, d), end = localMidnight(y, m, d + 1), out: { utc: number }[] = [];
  for (let utc = start; utc < end; utc += HALF) out.push({ utc });
  return out;
}

/** The index of the half hour holding utc, or -1. */
export function cellIndex(cells: readonly { utc: number }[], utc: number): number {
  for (let n = 0; n < cells.length; n++) if (cells[n].utc <= utc && utc < cells[n].utc + HALF) return n;
  return -1;
}

/** The same local time of day as `fromUtc`, on another date. On clock-change days a time that doesn't exist moves to
    the next half hour that does, and a time that happens twice takes the first. */
export function sameTimeOn(y: number, m: number, d: number, fromUtc: number): number {
  const t = whenAt(fromUtc).t, cells = halfHours(y, m, d);
  for (const c of cells) {
    const ct = whenAt(c.utc).t;
    if (ct <= t && t < ct + 30) return c.utc + (t - ct) * 60000;
  }
  for (const c of cells) if (whenAt(c.utc).t >= t) return c.utc;
  return cells[cells.length - 1].utc;
}

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -6, PageUp: 6 };

/** The half hour a key moves the scrubber to (clamped to the day), or null for a key it ignores. */
export function keyStep(key: string, idx: number, n: number): number | null {
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  const d = STEPS[key];
  return d === undefined ? null : Math.min(n - 1, Math.max(0, idx + d));
}

/** Morning, afternoon and evening levels for a date: the best (lowest) across spots, or one spot's when `spot` is set.
    null when there is no week (typed values or no forecast) or no spot has a forecast for that part. */
export function dayParts(week: readonly WeekDay[] | null, date: string, spot?: number): (number | null)[] {
  const day = week ? week.filter(w => w.date === date)[0] : undefined;
  if (!day) return [null, null, null];
  const rows = spot === undefined ? day.row : [day.row[spot]];
  return [0, 1, 2].map(p => {
    let best: number | null = null;
    rows.forEach(r => { const v = r[p]; if (v !== null && (best === null || v < best)) best = v; });
    return best;
  });
}

/** Legacy setTimeFor: minutes after local midnight to start a window an hour before sunrise or two before sunset. */
export function sunStart(y: number, m: number, d: number, at: LatLon, which: 'dawn' | 'dusk'): number {
  const sun = sunTimes(y, m, d, at.lat, at.lon);
  return Math.max(0, Math.floor((which === 'dawn' ? sun.rise - 60 : sun.set - 120) / 15) * 15);
}

/** The start (UTC ms) of the Dawn or Dusk preset's 3 h window on the local day holding dayUtc. */
export function sunPresetStart(dayUtc: number, at: LatLon, which: 'dawn' | 'dusk'): number {
  const w = whenAt(dayUtc);
  return whenLocal(w.local.slice(0, 10), hm(sunStart(w.y, w.month, w.d, at, which))).utc;
}

/** The start (UTC ms) of the Dawn preset's 3 h window on the local day after nowMs. */
export function tomorrowDawn(nowMs: number, at: LatLon): number {
  const t = weekDates(nowMs)[1];
  return whenLocal(t.date, hm(sunStart(t.y, t.m, t.d, at, 'dawn'))).utc;
}

export type Preset = 'now' | 'dawn' | 'dusk' | 'tomorrow';

/** Which preset the chosen window is, so its button shows pressed: Now while following the clock; Tomorrow, Dawn or
    Dusk when the window is the 3 h one that button sets (at spot `at`); else null. Tomorrow wins over Dawn. */
export function activePreset(when: number, len: number, followNow: boolean, nowMs: number, at: LatLon): Preset | null {
  if (followNow) return 'now';
  if (len !== 3) return null;
  if (when === tomorrowDawn(nowMs, at)) return 'tomorrow';
  if (when === sunPresetStart(when, at, 'dawn')) return 'dawn';
  if (when === sunPresetStart(when, at, 'dusk')) return 'dusk';
  return null;
}

/** The spot the time bar's strip shows: the screen's spot (`fixed`, -1 for none); else the spot the verdict names
    (`follow`); else the best-ranked spot when any spot has a forecast for the window; else the chosen spot. */
export function stripSpot(fixed: number, follow: number | undefined, ranked: readonly { i: number; level: number | null }[], chosen: number): number {
  if (fixed >= 0) return fixed;
  if (follow !== undefined) return follow;
  const top = ranked[0];
  return top && top.level !== null ? top.i : chosen;
}

/** What the slider would read for `utc` on spot `i`'s strip, for buttons that move the time to announce. */
export function spokenAt(utc: number, i: number, ctx: CondCtx, tideOverride: TideState | null): string {
  const w = whenAt(utc), cells = dayTimeline(SPOTS[i], i, w.y, w.month, w.d, '', ctx, tideOverride);
  const k = cellIndex(cells, utc);
  return valueText(utc, k >= 0 ? cells[k].level : null, SPOTS[i].name);
}

/** The slider's spoken value: "Tue 24 Nov 07:30, Fair at Madalena", or "…, no forecast". */
export function valueText(utc: number, level: number | null, spotName: string): string {
  const w = whenAt(utc);
  return dayLabel({ y: w.y, m: w.month, d: w.d }) + ' ' + hmLocal(utc) + ', ' + (level === null ? 'no forecast' : LEVELS[level] + ' at ' + spotName);
}

/** One chip of the day strip. */
export type DayChip = {
  /** YYYY-MM-DD, local. */
  date: string;
  /** "Today" or a weekday, shown. */
  name: string;
  /** Day of the month, shown. */
  n: number;
  /** Short month, read out only. */
  mon: string;
  /** Morning, afternoon and evening levels; null is no forecast. */
  parts: (number | null)[];
};

/** A touch on the scrubber: what to do with it so far. `dx`, `dy` are the movement since the finger went down; `ended`
    is true on lift. A move that is mainly sideways (and over 6 px) starts a drag; a mainly vertical one is a page
    scroll and is dropped; a lift without vertical movement is a tap. */
export function touchIntent(dx: number, dy: number, ended: boolean): 'commit' | 'wait' | 'drop' {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ended) return ay <= 6 ? 'commit' : 'drop';
  if (ax > 6 && ax > ay) return 'commit';
  if (ay > 6 && ay >= ax) return 'drop';
  return 'wait';
}
