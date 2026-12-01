/* Text the app shows for the forecast: the exact strings legacy renderSummary and renderBest put in the DOM, as ordered
   parts. Joining the parts with nothing between them gives the element's textContent; parts that start or end with a
   space carry the literal spaces the legacy markup had between elements. The UI renders the same parts. */
import { LEVELS } from './conditions';
import type { CondCtx } from './conditions';
import { dayTimeline, fishWindows, stretches } from './forecast';
import type { Cell, FishWindows, Stretch, Summary } from './forecast';
import { sunTimes } from './sky';
import { labelOf } from './species';
import { tideExtremes } from './tide';
import { azParts, fmtWhen, hm, hmLocal, whenAt } from './time';
import type { Spot, Tide, TideState, When } from './types';

const HALF = 1800000;

/** The tide in words, e.g. "Rising, about 1.1 m. Next high 12:38 (1.6 m), low 18:50 (0.3 m)." */
export function tideText(o: Tide | null): string {
  if (!o) return 'No tide prediction for this time.';
  const names = { rising: 'Rising', falling: 'Falling', high: 'Slack high', low: 'Slack low' };
  const parts = ([['high', o.next.high], ['low', o.next.low]] as const)
    .filter((p): p is readonly ['high' | 'low', { t: number; h: number }] => !!p[1])
    .slice().sort((x, y) => x[1].t - y[1].t)
    .map((p) => p[0] + ' ' + hmLocal(p[1].t) + ' (' + p[1].h.toFixed(1) + ' m)');
  return names[o.state] + ', about ' + o.level.toFixed(1) + ' m' + (parts.length ? '. Next ' + parts.join(', ') : '') + '.';
}

export type SummaryTextOpts = { followNow: boolean; manual: boolean; loading: boolean; live: boolean };

/** The parts of the summary box, in order (legacy renderSummary). */
export function summaryParts(s: Summary, when: When, o: SummaryTextOpts): string[] {
  const head = (o.followNow ? 'Now' : fmtWhen(when)) + (o.manual ? ' · your own values' : '');
  const at = o.followNow ? 'right now' : 'at this time';
  if (s.kind === 'none') {
    const why = o.loading ? '' : o.live ? 'The forecast runs to ' + (s.end ? fmtWhen(s.end) : '') + '.' : 'The forecast could not be loaded.';
    const out = [head, o.loading ? 'Loading the forecast…' : 'No forecast for this time'];
    if (why) out.push(why + ' Tide, light and the fish in season are still shown for each spot.');
    out.push('Tide at ' + s.chosen.name + ':', ' ' + tideText(s.tide), 'Most in season:', ' ' + s.inSeason.map((sp) => sp.name).join(' and '));
    if (!o.loading) {
      if (!o.live) out.push('Try the forecast again');
      out.push('Enter conditions by hand');
    }
    return out;
  }
  if (s.kind === 'unsafe') {
    return [head, 'Stay off the rocks', 'Every spot is rated Unsafe ' + at + '.' + (s.why ? ' ' + s.why : ''), 'Look at the Week tab for a better day.'];
  }
  const out = [head, s.spot.name + ' ', LEVELS[s.level],
    (s.level === 0 ? 'The best spot ' : 'The least bad spot ') + at + (s.level === 2 ? ': every spot is Poor or worse.' : '.'),
    s.picked ? 'Your fish there:' : 'Top fish there:', ' ', s.top.sp.name, ' ' + s.top.score + ' (' + labelOf(s.top.score)[1] + ')',
    'Rest of the day:', ' ' + s.rest];
  if (s.chosen) out.push('Your chosen spot:', ' ' + s.chosen.spot.name + ' is ' + LEVELS[s.chosen.level] + '.');
  if (!s.isChosen) out.push('Show ' + s.spot.name);
  return out;
}

/** Everything renderBest shows for one spot and day. `sel` is the cell holding the chosen time (-1 if none);
    `inWin[n]` marks cells inside the chosen window; `keys` are sunrise, sunset and the tides in time order (minutes). */
export type BestTimes = {
  spot: Spot;
  tl: Cell[];
  stretches: Stretch[];
  fish: FishWindows | null;
  sel: number;
  inWin: boolean[];
  today: boolean;
  /** Local minutes now, when `today`. */
  nowMin: number;
  sun: { rise: number; set: number };
  keys: { m: number; name: string }[];
  readout: { time: string; text: string } | null;
  stripLabel: string;
  barsLabel: string;
};

/** `rel`: as dayTimeline (true for a picked fish, false for a fish shown by default). */
export function bestTimes(when: When, spot: Spot, i: number, fishId: string, ctx: CondCtx, len: number, nowMs: number, tideOverride?: TideState | null, rel = true): BestTimes {
  const tl = dayTimeline(spot, i, when.y, when.month, when.d, fishId, ctx, tideOverride, rel), N = tl.length;
  const st = stretches(tl), fish = fishId ? fishWindows(tl, fishId) : null, top = fish ? fish.top : [];
  let sel = -1;
  tl.forEach((c, n) => { if (c.utc <= when.utc && when.utc < c.utc + HALF) sel = n; });
  const winEnd = when.utc + len * 3600000;
  const sun = sunTimes(when.y, when.month, when.d, spot.lat, spot.lon), lag = (spot.tideLag || 0) * 60000;
  const keys = [{ m: sun.rise, name: 'Sunrise' }, { m: sun.set, name: 'Sunset' }];
  tideExtremes(tl[0].utc - lag, tl[N - 1].utc + HALF - lag).forEach((e) => {
    keys.push({ m: whenAt(e.t + lag).t, name: (e.high ? 'High tide ' : 'Low tide ') + e.h.toFixed(1) + ' m' });
  });
  keys.sort((x, y) => x.m - y.m);
  const np = azParts(new Date(nowMs)), today = np.year === when.y && np.month === when.month && np.day === when.d;
  const c0 = sel >= 0 ? tl[sel] : null;
  const readout = c0 ? {
    time: hmLocal(c0.utc) + '–' + hmLocal(c0.utc + HALF),
    text: (c0.level === null ? 'no forecast' : LEVELS[c0.level]) + (fish && c0.level !== null ? ', ' + fish.sp.name + ' ' + Math.round(fish.sc[sel]) : '')
  } : null;
  return {
    spot, tl, stretches: st, fish, sel, today, nowMin: np.hour * 60 + np.minute, sun, keys, readout,
    inWin: tl.map((c) => c.utc + HALF > when.utc && c.utc < winEnd),
    stripLabel: 'Fishability: ' + (st.length ? st.map((r) => LEVELS[r.level] + ' ' + r.label).join(', ') : 'no forecast for this date'),
    barsLabel: fish ? 'Score for ' + fish.sp.name + ' through the day. ' +
      (top.length ? 'Best windows: ' + top.map((r) => r.label + ' (' + Math.round(r.peak) + ')').join(', ') : 'No standout window.') : ''
  };
}

/** The text parts of the best-times box, in order (legacy renderBest). */
export function bestTimesParts(b: BestTimes): string[] {
  const out = ['Through the day at ' + b.spot.name];
  if (b.stretches.length) b.stretches.forEach((r) => out.push(r.label, LEVELS[r.level]));
  else out.push('No forecast for this date.');
  const f = b.fish;
  if (f) {
    if (f.flat) out.push(f.sp.name + ' scores about the same all day (' + Math.round(f.flat.lo) + '–' + Math.round(f.flat.hi) + '), so no time stands out.');
    else if (f.top.length) f.top.forEach((r) => out.push(r.label, f.sp.name + ' ' + Math.round(r.peak), LEVELS[r.level]));
    else out.push('No standout window for ' + f.sp.name + ' on this date.');
  }
  out.push('00', '06', '12', '18', '24');
  if (b.readout) out.push(b.readout.time, ' ' + b.readout.text);
  out.push('Dark', 'Tide height');
  if (b.today) out.push('Now');
  b.keys.forEach((k) => out.push(hm(k.m), k.name));
  out.push('Fishability for each half hour from the forecast. ' + (f ? 'The bars show the ' + f.sp.name + ' score.' : 'Pick a fish above to see its score through the day.') +
    ' Tap the timeline, or use the arrow keys on it, to pick a time.');
  return out;
}
