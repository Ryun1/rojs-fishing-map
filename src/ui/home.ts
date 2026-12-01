/* Words and numbers for the home screen that the engine's text builders don't cover: the ranked heading and cards
   (legacy renderRanked), the warning banner and note (renderWarnBanner, renderWarnNote) and the map's wind and sea
   dials (drawMap). Same strings as legacy. */
import { SPOTS } from '../engine/data';
import { LEVELS, spotCond, type Cond, type CondCtx, type Live, type Warning, warnUtc } from '../engine/conditions';
import { SLOTS, dayTimeline, type Cell, type RankedSpot, type WeekDay } from '../engine/forecast';
import { F } from '../engine/geo';
import { sunTimes } from '../engine/sky';
import { rankAt } from '../engine/species';
import { DAYS, MONTHS, fmtWhen, hm, hmLocal, localMidnight, whenAt } from '../engine/time';
import type { Spot, TideState, When } from '../engine/types';

/** "Best spots, Tue 24 Nov 23:00–02:00 next day". */
export function rankedHeading(when: When, len: number): string {
  const end = whenAt(when.utc + len * 3600000);
  const later = end.y * 10000 + end.month * 100 + end.d > when.y * 10000 + when.month * 100 + when.d;
  const dow = DAYS[new Date(Date.UTC(when.y, when.month - 1, when.d)).getUTCDay()];
  return 'Best spots, ' + dow + ' ' + when.d + ' ' + MONTHS[when.month - 1].slice(0, 3) + ' ' + hm(when.t) + '–' + hm(end.t) + (later ? ' next day' : '');
}

/** The best fish over the window: "White seabream 85 at 11:00"; the unsafe line; or '' with no forecast. */
export function cardLine(r: RankedSpot): string {
  if (r.score !== null && r.sp && r.at !== null) return r.sp.name + ' ' + r.score + ' at ' + hmLocal(r.at);
  return r.level === 3 ? 'No species score: unsafe for the whole window' : '';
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
    "until sunset" when the run covers every counted cell. null with no counted cell. */
export function bestTime(cells: readonly Cell[], fromUtc: number, sun: { rise: number; set: number }): BestTime | null {
  const ok = (c: Cell) => sun.rise <= c.utc && c.utc < sun.set && c.utc + HALF > fromUtc && c.level !== null && c.level !== 3;
  const idx: number[] = [];
  cells.forEach((c, n) => { if (ok(c)) idx.push(n); });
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
  const [p, q] = best as [number, number];
  const from = cells[idx[p]].utc, to = cells[idx[q]].utc + HALF;
  return { level, from, to, label: p === 0 && q === idx.length - 1 ? 'until sunset' : hmLocal(from) + '–' + hmLocal(to), tomorrow: false };
}

/* Sunrise and sunset at a spot on a local day, as UTC ms. */
function sunUtc(spot: Spot, y: number, m: number, d: number): { rise: number; set: number } {
  const mid = localMidnight(y, m, d), s = sunTimes(y, m, d, spot.lat, spot.lon);
  return { rise: mid + s.rise * 60000, set: mid + s.set * 60000 };
}

/** Today's bestTime at the spot, else tomorrow's daylight from sunrise (tomorrow: true); null when neither has a rated non-Unsafe cell. */
export function bestTimeFor(spot: Spot, i: number, when: When, ctx: CondCtx, tideOverride: TideState | null): BestTime | null {
  const today = bestTime(dayTimeline(spot, i, when.y, when.month, when.d, '', ctx, tideOverride), when.utc, sunUtc(spot, when.y, when.month, when.d));
  if (today) return today;
  const dt = new Date(Date.UTC(when.y, when.month - 1, when.d + 1));
  const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate(), sun = sunUtc(spot, y, m, d);
  const next = bestTime(dayTimeline(spot, i, y, m, d, '', ctx, tideOverride), sun.rise, sun);
  return next ? { ...next, tomorrow: true } : null;
}

/** "best 06:00–09:00" when best.level === level, else "Good 15:00–17:00"; "Tomorrow " prefixed when best.tomorrow. */
export function bestText(level: number, best: BestTime): string {
  return (best.tomorrow ? 'Tomorrow ' : '') + (best.level === level ? 'best' : LEVELS[best.level]) + ' ' + best.label;
}

/** "fishable until HH:MM" when the first cell in [fromUtc, toUtc) is Good or Fair (until the end of that run, within
    the range), else "fishable from HH:MM" at the first Good or Fair cell in the range, else null. A cell counts when
    its half hour overlaps the range, so the cell in progress at fromUtc is the first. */
export function fishableIn(cells: readonly Cell[], fromUtc: number, toUtc: number): string | null {
  const inRange = cells.filter((c) => c.utc + HALF > fromUtc && c.utc < toUtc);
  const fish = (c: Cell) => c.level !== null && c.level <= 1;
  if (!inRange.length) return null;
  if (fish(inRange[0])) {
    let n = 0;
    while (n + 1 < inRange.length && fish(inRange[n + 1])) n++;
    return 'fishable until ' + hmLocal(inRange[n].utc + HALF);
  }
  const first = inRange.find(fish);
  return first ? 'fishable from ' + hmLocal(first.utc) : null;
}

export type Better = { kind: 'better'; day: WeekDay; slot: number; si: number; level: number; label: string } | { kind: 'best' };

/** The earliest week slot after the window [fromUtc, fromUtc + len h) where some spot beats the best level of the
    slots the window overlaps (`fallback` when it overlaps none); { kind: 'best' } when none does; null with no week or
    no baseline. */
export function betterSlot(week: readonly WeekDay[] | null, fromUtc: number, len: number, fallback: number | null): Better | null {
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
  if (base === null) base = fallback;
  if (base === null) return null;
  const w = whenAt(fromUtc), day0 = Date.UTC(w.y, w.month - 1, w.d);
  for (const x of slots) {
    if (x.a < toUtc) continue;
    let si = -1, level = base as number;
    levels(x.day, x.s).forEach((lv, n) => { if (lv !== null && lv < level) { level = lv; si = n; } });
    if (si < 0) continue;
    const dayUtc = Date.UTC(x.day.y, x.day.m - 1, x.day.d), diff = Math.round((dayUtc - day0) / 864e5);
    const when = diff === 0 ? 'This' : diff === 1 ? 'Tomorrow' : DAYS[new Date(dayUtc).getUTCDay()];
    return { kind: 'better', day: x.day, slot: x.s, si, level, label: 'Better: ' + when + ' ' + SLOTS[x.s][2] + ' at ' + SPOTS[si].name };
  }
  return { kind: 'best' };
}

export type Headline =
  | { kind: 'go'; r: RankedSpot; best: BestTime | null; fish: string[] }
  | { kind: 'unsafe'; r: RankedSpot; fishable: string | null }
  | { kind: 'none' };

/** What the headline card says, from the top-ranked spot: 'none' with no forecast, 'unsafe' when even it has an
    Unsafe half hour in the window (with the short fishable stretch, if any), else 'go' with its best time and top two fish. */
export function headline(ranked: readonly RankedSpot[], when: When, len: number, ctx: CondCtx, tideOverride: TideState | null): Headline {
  const r = ranked[0];
  if (!r || r.level === null) return { kind: 'none' };
  const toUtc = when.utc + len * 3600000;
  if (r.level === 3) {
    /* Each local day the window touches, so a window across midnight reads on into the next day. */
    const cells: Cell[] = [];
    for (let t = when.utc; ; ) {
      const w = whenAt(t), tl = dayTimeline(r.spot, r.i, w.y, w.month, w.d, '', ctx, tideOverride);
      cells.push(...tl);
      const end = tl.length ? tl[tl.length - 1].utc + HALF : toUtc;
      if (end >= toUtc) break;
      t = end;
    }
    return { kind: 'unsafe', r, fishable: fishableIn(cells, when.utc, toUtc) };
  }
  const fish = rankAt(r.spot, spotCond(r.spot, r.i, when, ctx), when, tideOverride).slice(0, 2).map((x) => x.sp.name);
  return { kind: 'go', r, best: bestTimeFor(r.spot, r.i, when, ctx, tideOverride), fish };
}
