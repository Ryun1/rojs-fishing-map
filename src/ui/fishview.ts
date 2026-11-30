/* Pure helpers behind the Fish screens: the legacy Seasons copy, a row's line when it has no best spot, and the memo
   for each fish's best week. */
import type { CondCtx } from '../engine/conditions';
import { fishWeek, type FishDay } from '../engine/forecast';
import { seasonLevel } from '../engine/species';
import { whenAt } from '../engine/time';
import type { Species, TideState } from '../engine/types';

/** Legacy renderGrid's note when nothing is rated at the chosen time. */
export const NEEDS_FORECAST = 'Needs a forecast for this time.';
export const NO_SPOT = 'No Good or Fair spot';

/* Legacy Seasons tab (tests/legacy/index.html, the Seasons section), verbatim. */
export const CAVEAT_LEAD = 'Take these with a pinch of salt.';
export const CAVEAT = 'They come from commercial boat landings, not shore fishing. Boats fish deeper, further out and for the market, so these curves show roughly when each fish is around, not when it bites from the rocks. Your own catches and local knowledge count for more.';
export const SOURCE = 'From 32 years of monthly fish-auction landings by boats on Pico (SREA, 1994 to 2025), smoothed. The landings also follow quotas, market prices and the days boats can go out. Reef fish that live on the coast all year (sargo, veja, moray, comber, two-banded seabream, scorpionfish, grouper and bogue) never fall below a moderate level. Lizardfish is too rarely landed to have a curve, so it is shown as a flat guess.';

/** True for a fish with no landings curve (ev.season 'estimated', the lizardfish): its season is a flat guess. */
export const seasonGuessed = (sp: Species): boolean => sp.ev.season === 'estimated';

/** A fish's season strength for a month (1 to 12): 0 to 100, with its word and shade class. A guessed season has no
    value and the word 'No data' (legacy renderSeasons shows '–' and 'No data'). */
export function seasonOf(sp: Species, month: number): { value: number | null; word: string; cls: string } {
  if (seasonGuessed(sp)) return { value: null, word: 'No data', cls: '' };
  const v = sp.season[month - 1], lv = seasonLevel(v);
  return { value: Math.round(v * 100), word: lv[0], cls: lv[1] };
}

/** The fish list's order: by best score (fish with none after), then as the legacy Seasons tab ranks a month: fish with
    a guessed season last, then by season strength, then by name. With no forecast this is the legacy season order. */
export function fishOrder<T extends { sp: Species; score: number | null }>(list: T[], month: number): T[] {
  const sc = (x: T): number => (x.score === null ? -1 : x.score);
  return list.slice().sort((a, b) => sc(b) - sc(a) || Number(seasonGuessed(a.sp)) - Number(seasonGuessed(b.sp)) ||
    b.sp.season[month - 1] - a.sp.season[month - 1] || a.sp.name.localeCompare(b.sp.name));
}

/** What a fish's best week depends on: the fish, the forecast and warnings, the local day and the half hour (today leaves
    out the half hours that are over), the position and any typed tide. */
export function weekKey(fishId: string, ctx: CondCtx, nowMs: number, tideOverride: TideState | null): string {
  const w = whenAt(nowMs);
  return [fishId, ctx.live ? ctx.live.at : 0, JSON.stringify(ctx.warnings), w.y + '-' + w.month + '-' + w.d,
    Math.floor(nowMs / 1800000),
    ctx.gps ? ctx.gps.lat + ',' + ctx.gps.lon : '', tideOverride ?? ''].join('|');
}

/* A few weeks are kept: going back and forth between fish should not recompute. */
const memo = new Map<string, FishDay[]>();
const MEMO_MAX = 16;

/** The cached best week for a key, if it has been worked out. */
export function cachedWeek(key: string): FishDay[] | undefined { return memo.get(key); }

/** The best week for a fish (engine fishWeek, about 140 ms the first time with 13 spots), remembered under `weekKey`. */
export function bestWeek(fishId: string, ctx: CondCtx, nowMs: number, tideOverride: TideState | null): FishDay[] {
  const key = weekKey(fishId, ctx, nowMs, tideOverride), hit = memo.get(key);
  if (hit) return hit;
  const out = fishWeek(fishId, ctx, nowMs, tideOverride);
  if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value as string);
  memo.set(key, out);
  return out;
}

/** The fish whose row the list focuses when it mounts again (set when a fish page is left for the list). */
export const fishReturn: { id: string | null } = { id: null };
