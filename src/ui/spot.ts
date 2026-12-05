/* Words for the spot screen that the engine's text builders don't cover: the conditions (legacy detailHtml), the not-rated
   line, the limits, the source line, the fish note (renderRank) and the score breakdown's footnote (factorsHtml). Same
   strings as legacy; the condition lines are split into a tile's value and the rest. */
import { limitsFor, type Cond, type CondCtx, type Live } from '../engine/conditions';
import { spotWindow } from '../engine/forecast';
import { bft, compass16 } from '../engine/geo';
import { anomText, ctxFor, signed, type Score, type Unscored } from '../engine/species';
import { moonInfo } from '../engine/sky';
import { tideText } from '../engine/text';
import { fmtWhen, hm, localMidnight, MONTHS, whenAt } from '../engine/time';
import { bestText, bestTimeFor, cellsUntil, fishableIn } from './home';
import type { Spot, TideState, When } from '../engine/types';
import type { RatedCond } from '../engine/conditions';

export const BFT_NAME = ['calm', 'light air', 'light breeze', 'gentle breeze', 'moderate breeze', 'fresh breeze', 'strong breeze', 'near gale', 'gale', 'strong gale', 'storm', 'violent storm', 'hurricane force'];

/* The legacy what-if form's tide options, as the "set by hand" note names them. */
const TIDE_NAME: Record<TideState, string> = { rising: 'rising', falling: 'falling', high: 'slack high', low: 'slack low' };

/** "west coast, Faial channel · faces NW". */
export function placeLine(spot: Spot): string {
  return spot.coast + ' · faces ' + compass16(spot.face);
}

export function mapsUrl(spot: Spot): string {
  return 'https://www.google.com/maps/search/?api=1&query=' + spot.lat + ',' + spot.lon;
}

/** One conditions tile: its label, the value in large type, and the rest of the legacy line. */
export type Tile = { k: string; v: string; s: string };

const rated = (c: Cond): c is RatedCond => !!c.raw && !!c.rating;

/** The conditions as tiles: Waves here, Wind, Swell, Tide, Sea and Light; only Tide and Light without a forecast. Light carries
    the moon phase, as legacy's sun line did (for planning only; it changes no rating). */
export function condTiles(spot: Spot, c: Cond, when: When, tideOverride: TideState | null): Tile[] {
  const tt = tideText(c.tide), cut = c.tide ? tt.indexOf(', ') : -1;
  const hand = tideOverride ? ' (You set the tide to ' + TIDE_NAME[tideOverride] + ' by hand.)' : '';
  const tide: Tile = cut > 0 ? { k: 'Tide', v: tt.slice(0, cut), s: tt.slice(cut + 2) + hand } : { k: 'Tide', v: '—', s: tt + hand };
  const lightWord = c.night ? 'after dark' : c.phase === 'day' ? 'daylight' : c.phase;
  const light: Tile = { k: 'Light', v: lightWord[0].toUpperCase() + lightWord.slice(1), s: 'sunrise ' + hm(c.sun.rise) + ', sunset ' + hm(c.sun.set) + ' · ' + moonInfo(when.y, when.month, when.d) };
  if (!rated(c)) return [tide, light];
  const r = c.raw, bw = bft(r.wind);
  const shelter = c.exposure >= 1 ? 'open to this swell' : c.exposure <= 0.2 ? 'sheltered from this swell' : 'partly sheltered from this swell';
  return [
    { k: 'Waves here', v: 'about ' + c.eff.toFixed(1) + ' m', s: 'at the spot (' + shelter + ')' },
    { k: 'Wind', v: 'Force ' + bw + ' from ' + compass16(r.windDir as number),
      s: BFT_NAME[bw] + ', ' + c.rel + (r.gust ? ', gusts force ' + bft(r.gust) : '') + ' · ' + Math.round(r.wind) + (r.gust ? '–' + Math.round(r.gust) : '') + ' km/h' },
    { k: 'Swell', v: c.swellH.toFixed(1) + ' m from ' + compass16(c.swellDir as number),
      s: [c.swellPer ? Math.round(c.swellPer) + ' s' : '', r.windWaveH ? 'plus ' + r.windWaveH.toFixed(1) + ' m wind chop from ' + compass16(r.windWaveDir as number) : '']
        .filter(Boolean).join(', ') },
    tide,
    r.sst != null ? { k: 'Sea', v: r.sst.toFixed(1) + ' °C', s: anomText(ctxFor(when, c).anom) } : { k: 'Sea', v: '—', s: 'temperature unknown' },
    light,
  ];
}

/** The likely-fish list by default shows every fish scoring at least this ("Possible" or better, as labelOf), */
export const FISH_CUT = 45;
/** ... and never fewer than this many. */
export const FISH_MIN = 3;

/** The fish the spot's list shows by default, in the given order (best first, as rankAt gives them): those scoring
    FISH_CUT or more, at least the first FISH_MIN, and any whose breakdown is open (`open`, by species id). */
export function fishShown<T extends { sp: { id: string }; r: { score: number } }>(fish: T[], open: Record<string, boolean>): T[] {
  return fish.filter((x, k) => k < FISH_MIN || x.r.score >= FISH_CUT || !!open[x.sp.id]);
}

/** The last hour of the loaded forecast in words, or null with none. */
export function forecastEnd(live: Live | null): string | null {
  const t = live && live.m[0] && live.m[0].time;
  return t && t.length ? fmtWhen(whenAt(t[t.length - 1] * 1000)) : null;
}

/** Said when the spot has no forecast for the time; `end` is set when a loaded forecast is in use. */
export function notRated(end: string | null): string {
  return 'No forecast for this time, so this spot is not rated.' + (end ? ' The forecast runs to ' + end + '.' : '');
}

/** Above the fish list when the spot is not rated (legacy #spotnote). */
export const SEASON_ALONE = 'No forecast for this time, so the fish are ranked by season alone.';

/** Under the reasons: where the values came from. */
export function sourceLine(c: Cond, when: When): string {
  return (c.raw && c.raw.src === 'live' ? 'Forecast for ' + fmtWhen(when) : 'Values entered by hand') + '. The rating describes the forecast, not the rocks on the day.';
}

/** "Limits used here", one line each. */
export function limitsLines(spot: Spot): string[] {
  const L = limitsFor(spot);
  return [
    'Unsafe: waves ' + L.unsafeWave + ' m, wind force ' + L.unsafeWind + ', gusts force ' + L.unsafeGust + '.',
    'Poor: waves ' + L.poorWave + ' m, wind force ' + L.poorWind + ' (' + L.poorOnshoreWind + ' onshore), gusts force ' + L.poorGust + '.',
    'Fair: waves ' + L.fairWave + ' m, wind force ' + L.fairWind + ' (' + L.fairOnshoreWind + ' onshore), gusts force ' + L.fairGust + '.',
    'After dark every wave limit is ' + L.nightWaveCut + ' m lower, and for long swell the ' + L.nightWaveCut + ' m is scaled up by the same period factor as the height.',
    'Swell longer than ' + L.surgeRefPeriod + ' s counts as higher: wave height is multiplied by period / ' + L.surgeRefPeriod + ', up to ' + L.surgeMax + ' times.',
  ];
}
export const LIMITS_NOTE = 'These are cautious starting numbers, to be tuned as days out show what is really too rough.';

/** Above the fish when the spot is Unsafe or Poor (legacy renderRank); null otherwise. The Unsafe one follows "Stay off the rocks.". */
export function fishNote(spot: Spot, c: Cond): { unsafe: boolean; text: string } | null {
  if (c.rating && c.rating.level === 3) return { unsafe: true, text: spot.name + ' is rated Unsafe at this time, so species scores are capped.' };
  if (c.rating && c.rating.level === 2) return { unsafe: false, text: 'These scores assume you can fish. ' + spot.name + ' is rated Poor at this time.' };
  return null;
}

/** The sentence under a score's breakdown (legacy factorsHtml). */
export function breakdownNote(r: Score | Unscored, month: number): string {
  if (!r.f) return 'Without a forecast only how often it is caught from the shore and the season count, for ' + MONTHS[month - 1] + '.';
  const s = r as Score, pts = (k: 'temp' | 'wave' | 'tide'): string => signed(Math.round(s.adj[k] * 100));
  return 'The score is these multiplied together, so one weak part pulls it down. ' +
    'Conditions: sea ' + anomText(s.anom) + ' (' + pts('temp') + ', estimated); swell ' + pts('wave') + ' and tide ' + pts('tide') + ' (angler lore).' +
    (s.capped ? ' Capped at 15 because the spot is Unsafe.' : '');
}

/** The line under the spot's name, with the window's level for its badge (the level Home ranks the spot by, so the two
    match): "Fishable · best 06:00–09:00" (or "Poor · …" when the window is Poor) by the Home headline's rules, its day
    word relative to today (`nowMs`); when Unsafe, when it is fishable later today ("Unsafe · fishable from 15:00") or
    "Unsafe for the rest of the day", with `why` the window's worst reason (as Home's unsafe card gives it); "No
    forecast for this time" with none. */
export function spotAnswer(spot: Spot, i: number, when: When, len: number, ctx: CondCtx, tideOverride: TideState | null, nowMs: number): { level: number | null; line: string; why: string | null } {
  const win = spotWindow(spot, i, when.utc, len, '', ctx, tideOverride), level = win.level;
  if (level === null) return { level, line: 'No forecast for this time', why: null };
  if (level === 3) {
    /* To the end of the day, or of the window when it runs past midnight. */
    const to = Math.max(when.utc + len * 3600000, localMidnight(when.y, when.month, when.d + 1));
    const f = fishableIn(cellsUntil(spot, i, when.utc, to, ctx, tideOverride), when.utc, to);
    return { level, line: f ? 'Unsafe · ' + f : 'Unsafe for the rest of the day', why: win.worstWhy };
  }
  const best = bestTimeFor(spot, i, when, ctx, tideOverride), word = level === 2 ? 'Poor' : 'Fishable';
  return { level, line: best ? word + ' · ' + bestText(level, best, nowMs) : word, why: null };
}
