/* Words and numbers for the home screen that the engine's text builders don't cover: the headline, the spot cards
   (legacy renderRanked), the warning banner and note (renderWarnBanner, renderWarnNote) and the map's wind and sea
   dials (drawMap). Same strings as legacy. */
import { SPOTS } from '../engine/data';
import { LEVELS, spotCond, type Cond, type CondCtx, type Live, type Warning, warnUtc } from '../engine/conditions';
import { SLOTS, dayTimeline, type Cell, type RankedSpot, type WeekDay } from '../engine/forecast';
import { F } from '../engine/geo';
import { sunTimes } from '../engine/sky';
import { rankAt } from '../engine/species';
import { DAYS, fmtWhen, hm, hmLocal, localMidnight, pad, whenAt, whenLocal } from '../engine/time';
import type { Spot, TideState, When } from '../engine/types';

/** A spot rated Poor or Unsafe over the window gets a compact card: no fish line or picture, only the reason. */
export const compactCard = (r: RankedSpot): boolean => r.level !== null && r.level >= 2;

/** The best fish over the window on a Good or Fair card: "White seabream 85 at 11:00"; '' on a compact card (the badge
    says Poor or Unsafe) or with no score. */
export function cardLine(r: RankedSpot): string {
  if (compactCard(r)) return '';
  return r.score !== null && r.sp && r.at !== null ? r.sp.name + ' ' + r.score + ' at ' + hmLocal(r.at) : '';
}

export function worstText(r: RankedSpot): string | null {
  return r.worstWhy ? 'At worst: ' + r.worstWhy : null;
}

/** True when the forecast covers some, but not all, of the window. */
export const partial = (r: RankedSpot): boolean => r.missing > 0 && r.samples > r.missing;

/** Shown over the cards when no spot has a forecast for the window; null otherwise. */
export function rankMsg(ranked: readonly RankedSpot[], hasLive: boolean): string | null {
  if (!ranked.every((r) => r.level === null)) return null;
  return hasLive ? 'The loaded forecast does not cover this window.' : 'No forecast loaded. Refresh the forecast, or enter conditions by hand under About.';
}

/** The warnings in force, after "IPMA warning in force:"; null when none. */
export function warnBanner(active: readonly Warning[]): string | null {
  if (!active.length) return null;
  return active.map((x) => {
    const eu = warnUtc(x.endTime);
    const until = Number.isNaN(eu) ? '' : ' until ' + fmtWhen(whenAt(eu));
    return (/Agita/.test(x.awarenessTypeName) ? 'sea state' : /Trovoada/.test(x.awarenessTypeName) ? 'thunderstorm' : 'wind') + ' (' + x.awarenessLevelID + ')' + until;
  }).join('; ') + '.';
}

/** Saved or fetched warnings can be missing or older than the forecast in use; '' when they are current. */
export function warnNote(warnAt: number | null, live: Live | null): string {
  if (!warnAt) return 'Official warnings not checked.';
  if (live && warnAt < live.at - 15 * 60000) {
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Atlantic/Azores', weekday: 'short' }).format(new Date(warnAt));
    return 'Official warnings not checked since ' + day + ' ' + hmLocal(warnAt) + '.';
  }
  return '';
}

export type Dial = { from: number; label: string };
/** The island-wide wind (mean vector over the spots) and the biggest swell, each with the direction it comes from. */
export function dials(conds: readonly Cond[]): { wind: Dial | null; sea: Dial | null } {
  let wx = 0, wy = 0, wn = 0;
  let big: Cond | null = null;
  conds.forEach((c) => {
    if (!c.raw) return;
    const a = (c.raw.windDir ?? 0) * Math.PI / 180;
    wx += c.raw.wind * Math.sin(a); wy += c.raw.wind * Math.cos(a); wn++;
    if (!big || (c.swellH ?? 0) > (big.swellH ?? 0)) big = c;
  });
  const b = big as Cond | null;
  return {
    wind: wn ? { from: Math.round((Math.atan2(wx, wy) * 180 / Math.PI + 360) % 360), label: 'Wind ' + F(Math.sqrt(wx * wx + wy * wy) / wn) } : null,
    sea: b ? { from: Math.round(b.swellDir ?? 0), label: 'Sea ' + (b.swellH ?? 0).toFixed(1) + ' m' } : null,
  };
}

/** A map marker's name: "Madalena, Fair". */
export function markerLabel(name: string, level: number | null): string {
  return name + ', ' + (level === null ? 'no forecast' : LEVELS[level]);
}

/** Where to put focus when Home shows again (the card or marker that opened a spot). */
export const homeReturn: { sel: string | null } = { sel: null };

/* ---------- The headline (spec sections 5 and 5a) ---------- */
const HALF = 1800000;

/** The best stretch of daylight from the window's start: `from` and `to` are UTC ms (to exclusive). */
export type BestTime = { level: number; from: number; to: number; label: string; tomorrow: boolean };

/** The best level among the daylight cells from `fromUtc` on (the cell in progress counts; Unsafe and unrated cells
    don't), then the longest run at that level, the earliest on a tie. label: "HH:MM–HH:MM" (local, end exclusive), or
    "until sunset" when the run covers every daylight cell left (so an Unsafe or unrated cell before sunset rules it
    out). null with no counted cell. */
export function bestTime(cells: readonly Cell[], fromUtc: number, sun: { rise: number; set: number }): BestTime | null {
  const day: number[] = [];
  cells.forEach((c, n) => { if (sun.rise <= c.utc && c.utc < sun.set && c.utc + HALF > fromUtc) day.push(n); });
  const idx = day.filter((n) => cells[n].level !== null && cells[n].level !== 3);
  if (!idx.length) return null;
  const level = Math.min(...idx.map((n) => cells[n].level as number));
  let best: [number, number] | null = null;
  for (let p = 0; p < idx.length; p++) {
    if (cells[idx[p]].level !== level) continue;
    let q = p;
    while (q + 1 < idx.length && idx[q + 1] === idx[q] + 1 && cells[idx[q + 1]].level === level) q++;
    if (!best || q - p > best[1] - best[0]) best = [p, q];
    p = q;
  }
  const a = idx[(best as [number, number])[0]], b = idx[(best as [number, number])[1]];
  const from = cells[a].utc, to = cells[b].utc + HALF;
  /* The run's cells are adjacent, so starting at the first daylight cell and ending at the last means no gap. */
  const toSunset = a === day[0] && b === day[day.length - 1];
  return { level, from, to, label: toSunset ? 'until sunset' : hmLocal(from) + '–' + hmLocal(to), tomorrow: false };
}

/** Sunrise and sunset at a spot on a local day, as UTC ms (through whenLocal, so right on the days the clocks change). */
export function sunUtc(spot: Spot, y: number, m: number, d: number): { rise: number; set: number } {
  const s = sunTimes(y, m, d, spot.lat, spot.lon), date = y + '-' + pad(m) + '-' + pad(d);
  return { rise: whenLocal(date, hm(s.rise)).utc, set: whenLocal(date, hm(s.set)).utc };
}

type DayCells = { cells: readonly Cell[]; sun: { rise: number; set: number } };

/** Today's bestTime from `fromUtc`; only when no daylight cell is left today, tomorrow's from sunrise (tomorrow: true).
    Daylight left that is all Unsafe or unrated gives null. */
export function bestOrTomorrow(today: DayCells, fromUtc: number, tomorrow: () => DayCells): BestTime | null {
  const left = today.cells.some((c) => today.sun.rise <= c.utc && c.utc < today.sun.set && c.utc + HALF > fromUtc);
  if (left) return bestTime(today.cells, fromUtc, today.sun);
  const t = tomorrow(), next = bestTime(t.cells, t.sun.rise, t.sun);
  return next ? { ...next, tomorrow: true } : null;
}

/** bestOrTomorrow at a spot, from the spot's day timelines (no fish picked) and its sunrise and sunset. */
export function bestTimeFor(spot: Spot, i: number, when: When, ctx: CondCtx, tideOverride: TideState | null): BestTime | null {
  return bestOrTomorrow({ cells: dayTimeline(spot, i, when.y, when.month, when.d, '', ctx, tideOverride), sun: sunUtc(spot, when.y, when.month, when.d) }, when.utc, () => {
    const dt = new Date(Date.UTC(when.y, when.month - 1, when.d + 1));
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    return { cells: dayTimeline(spot, i, y, m, d, '', ctx, tideOverride), sun: sunUtc(spot, y, m, d) };
  });
}

/** Local days from today (the local date at `nowMs`) to the local date y-m-d. */
function daysFromToday(y: number, m: number, d: number, nowMs: number): number {
  const t = whenAt(nowMs);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(t.y, t.month - 1, t.d)) / 864e5);
}

/** "best 06:00–09:00" when best.level === level, else "Good 15:00–17:00"; "until sunset" always names its level
    ("Fair until sunset"). When the best time is not on today (the local date at `nowMs`), whether it is the chosen day
    or the day after, its day is prefixed: "Tomorrow " when that is today + 1, else the weekday ("Thu "). */
export function bestText(level: number, best: BestTime, nowMs: number): string {
  const word = best.level === level && best.label !== 'until sunset' ? 'best' : LEVELS[best.level];
  const w = whenAt(best.from), diff = daysFromToday(w.y, w.month, w.d, nowMs);
  const day = diff === 0 ? '' : (diff === 1 ? 'Tomorrow' : DAYS[new Date(Date.UTC(w.y, w.month - 1, w.d)).getUTCDay()]) + ' ';
  return day + word + ' ' + best.label;
}

/** "fishable until HH:MM" when the first cell in [fromUtc, toUtc) is Good or Fair (until the end of that run, or the
    window's end if the run goes past it), else "fishable from HH:MM" at the first Good or Fair cell in the range, else null. A cell counts when
    its half hour overlaps the range, so the cell in progress at fromUtc is the first. */
export function fishableIn(cells: readonly Cell[], fromUtc: number, toUtc: number): string | null {
  const inRange = cells.filter((c) => c.utc + HALF > fromUtc && c.utc < toUtc);
  const fish = (c: Cell) => c.level !== null && c.level <= 1;
  if (!inRange.length) return null;
  if (fish(inRange[0])) {
    let n = 0;
    while (n + 1 < inRange.length && fish(inRange[n + 1])) n++;
    return 'fishable until ' + hmLocal(Math.min(inRange[n].utc + HALF, toUtc));
  }
  const first = inRange.find(fish);
  return first ? 'fishable from ' + hmLocal(first.utc) : null;
}

export type Better = { kind: 'better'; day: WeekDay; slot: number; si: number; level: number; label: string } | { kind: 'best' };

/** The earliest week slot after the window [fromUtc, fromUtc + len h) where some spot beats the baseline: the best
    of the levels of the slots the window overlaps and `fallback` (the window's own best level: a slot's level is its
    worst hour over 6 h, so it can be worse than the window); { kind: 'best' } when none does; null with no week or
    no baseline. Its day is named relative to today (the local date at `nowMs`): "This" today, "Tomorrow" today + 1,
    else the weekday. */
export function betterSlot(week: readonly WeekDay[] | null, fromUtc: number, len: number, fallback: number | null, nowMs: number): Better | null {
  if (!week || !week.length) return null;
  const toUtc = fromUtc + len * 3600000;
  const slots = week.flatMap((day) => SLOTS.map((sl, s) => {
    const mid = localMidnight(day.y, day.m, day.d);
    return { day, s, a: mid + sl[0] * 3600000, b: mid + sl[1] * 3600000 };
  })).sort((x, y) => x.a - y.a);
  const levels = (day: WeekDay, s: number) => day.row.map((r) => r[s]);
  let base: number | null = null;
  slots.filter((x) => x.a < toUtc && x.b > fromUtc).forEach((x) => levels(x.day, x.s).forEach((lv) => {
    if (lv !== null && (base === null || lv < base)) base = lv;
  }));
  if (fallback !== null && (base === null || fallback < base)) base = fallback;
  if (base === null) return null;
  for (const x of slots) {
    if (x.a < toUtc) continue;
    let si = -1, level = base as number;
    levels(x.day, x.s).forEach((lv, n) => { if (lv !== null && lv < level) { level = lv; si = n; } });
    if (si < 0) continue;
    const diff = daysFromToday(x.day.y, x.day.m, x.day.d, nowMs);
    const when = diff === 0 ? 'This' : diff === 1 ? 'Tomorrow' : DAYS[new Date(Date.UTC(x.day.y, x.day.m - 1, x.day.d)).getUTCDay()];
    return { kind: 'better', day: x.day, slot: x.s, si, level, label: 'Better: ' + when + ' ' + SLOTS[x.s][2] + ' at ' + SPOTS[si].name };
  }
  return { kind: 'best' };
}

/** The day timelines of every local day from fromUtc's to the one holding toUtc, so a range across midnight reads on
    into the next day. */
export function cellsUntil(spot: Spot, i: number, fromUtc: number, toUtc: number, ctx: CondCtx, tideOverride: TideState | null): Cell[] {
  const cells: Cell[] = [];
  for (let t = fromUtc; ; ) {
    const w = whenAt(t), tl = dayTimeline(spot, i, w.y, w.month, w.d, '', ctx, tideOverride);
    cells.push(...tl);
    const end = tl.length ? tl[tl.length - 1].utc + HALF : toUtc;
    if (end >= toUtc) break;
    t = end;
  }
  return cells;
}

export type Headline =
  | { kind: 'go'; r: RankedSpot; best: BestTime | null; fish: string[] }
  | { kind: 'unsafe'; r: RankedSpot; fishable: string | null; allRated: boolean }
  | { kind: 'none' };

/** What the headline card says, from the top-ranked spot: 'none' with no forecast, 'unsafe' when even it has an
    Unsafe half hour in the window (with the short fishable stretch, if any, and whether every spot is rated), else 'go' with its best time and top two fish. */
export function headline(ranked: readonly RankedSpot[], when: When, len: number, ctx: CondCtx, tideOverride: TideState | null): Headline {
  const r = ranked[0];
  if (!r || r.level === null) return { kind: 'none' };
  const toUtc = when.utc + len * 3600000;
  if (r.level === 3) {
    const cells = cellsUntil(r.spot, r.i, when.utc, toUtc, ctx, tideOverride);
    return { kind: 'unsafe', r, fishable: fishableIn(cells, when.utc, toUtc), allRated: ranked.every((x) => x.level !== null) };
  }
  const fish = rankAt(r.spot, spotCond(r.spot, r.i, when, ctx), when, tideOverride).slice(0, 2).map((x) => x.sp.name);
  return { kind: 'go', r, best: bestTimeFor(r.spot, r.i, when, ctx, tideOverride), fish };
}
