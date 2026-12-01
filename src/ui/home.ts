/* Words and numbers for the home screen that the engine's text builders don't cover: the ranked heading and cards
   (legacy renderRanked), the warning banner and note (renderWarnBanner, renderWarnNote) and the map's wind and sea
   dials (drawMap). Same strings as legacy. */
import { LEVELS, type Cond, type Live, type Warning } from '../engine/conditions';
import type { RankedSpot } from '../engine/forecast';
import { F } from '../engine/geo';
import { DAYS, MONTHS, fmtWhen, hm, hmLocal, whenAt } from '../engine/time';
import type { When } from '../engine/types';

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
    const e = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(x.endTime || '');
    const end = e ? fmtWhen({ y: +e[1], month: +e[2], d: +e[3], t: +e[4] * 60 + +e[5], utc: 0, local: '' }) : x.endTime;
    return (/Agita/.test(x.awarenessTypeName) ? 'sea state' : 'wind') + ' (' + x.awarenessLevelID + ') until ' + end;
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
