import { LIMITS } from './data';
import { bft } from './geo';
import type { RatedCond, Rating, Warning } from './conditions';
import type { Limits, Spot } from './types';

export const LEVELS = ['Good', 'Fair', 'Poor', 'Unsafe'];

export function limitsFor(spot: Spot): Limits {
  return { ...LIMITS, ...(spot.limits || {}) };
}

/* Long swell surges higher up the rocks than its open-sea height says: the effective height is multiplied by
   period / surgeRefPeriod, at least 1 and at most surgeMax. No period (hand-entered without one, or wind sea) is 1. */
export function surgeFactor(per: number | null | undefined, L: Limits): number {
  if (per == null || !(per > 0)) return 1;
  return Math.min(L.surgeMax, Math.max(1, per / L.surgeRefPeriod));
}

export function rate(spot: Spot, c: RatedCond, warns: Warning[]): Rating {
  const L = limitsFor(spot), cut = c.night ? L.nightWaveCut * c.surge : 0, r = c.raw;
  let level = 0;
  const why: [number, string][] = [];
  const dark = c.night ? ' after dark' : '';
  const k = c.surge, eff = Math.round(c.eff * 10) / 10, e = Math.round(eff * k * 10) / 10, on = c.rel === 'onshore', gust = r.gust || 0;
  const hit = (lv: number, text: string): void => { if (lv > level) level = lv; why.push([lv, text]); };
  const f1 = (x: number): string => (Math.round(x * 10) / 10).toFixed(1);
  /* The limits are compared with the surge-adjusted height, and after dark the night cut is scaled by the same
     factor, so surge never makes a rating less cautious than the unscaled height would. The surge is only worth saying above 1.05 and when it
     shows in the rounded height ("about 0.4 m, counted as 0.4 m" says nothing). */
  const surged = k > 1.05 && f1(e) !== f1(eff);
  const lead = surged ? 'Waves about ' + f1(eff) + ' m here, counted as ' + f1(e) + ' m for the ' + Math.round(c.surgePer as number) + ' s swell; ' : 'Waves about ' + f1(eff) + ' m here; ';
  if (e >= L.unsafeWave - cut) hit(3, lead + 'the Unsafe limit is ' + f1(L.unsafeWave - cut) + ' m' + dark + '.');
  else if (e >= L.poorWave - cut) hit(2, lead + 'Poor from ' + f1(L.poorWave - cut) + ' m' + dark + '.');
  else if (e >= L.fairWave - cut) hit(1, lead + 'Fair from ' + f1(L.fairWave - cut) + ' m' + dark + '.');
  const bw = bft(r.wind), bg = bft(gust);
  if (bw >= L.unsafeWind) hit(3, 'Wind force ' + bw + '; Unsafe from force ' + L.unsafeWind + '.');
  else if (bg >= L.unsafeGust) hit(3, 'Gusts force ' + bg + '; Unsafe from force ' + L.unsafeGust + '.');
  else if (bw >= L.poorWind || (on && bw >= L.poorOnshoreWind) || bg >= L.poorGust)
    hit(2, 'Wind force ' + bw + ' ' + c.rel + ', gusts force ' + bg + '; Poor from force ' + (on ? L.poorOnshoreWind + ' onshore' : L.poorWind) + ' or gusts force ' + L.poorGust + '.');
  else if (bw >= L.fairWind || (on && bw >= L.fairOnshoreWind) || bg >= L.fairGust)
    hit(1, 'Wind force ' + bw + ' ' + c.rel + ', gusts force ' + bg + '; Fair from force ' + (on ? L.fairOnshoreWind + ' onshore' : L.fairWind) + ' or gusts force ' + L.fairGust + '.');
  warns.forEach((w) => {
    const lvl = w.awarenessLevelID;
    if (/Trovoada/.test(w.awarenessTypeName)) {
      if (lvl === 'orange' || lvl === 'red') hit(3, 'Official IPMA thunderstorm warning (' + lvl + '): lightning risk on open rock.');
      else hit(2, 'Official IPMA thunderstorm warning (yellow): lightning risk on open rock.');
      return;
    }
    const sea = /Agita/.test(w.awarenessTypeName), name = (sea ? 'sea' : 'wind') + ' warning (' + lvl + ')';
    if (sea && (lvl === 'orange' || lvl === 'red')) hit(3, 'Official IPMA ' + name + ' for the central group.');
    else if (sea && c.exposure >= 0.75) hit(3, 'Official IPMA ' + name + ', and this spot is open to the swell.');
    else hit(2, 'Official IPMA ' + name + ' for the central group.');
  });
  why.sort((a, b) => b[0] - a[0]);
  return { level: level as Rating['level'], label: LEVELS[level], why: why.map((w) => w[1]),
    ok: (surged ? 'Waves about ' + f1(eff) + ' m here (counted as ' + f1(e) + ' m for the ' + Math.round(c.surgePer as number) + ' s swell)' : 'Waves about ' + f1(eff) + ' m here') + ' and wind force ' + bft(r.wind) + ' are under every limit' + dark + '.' };
}
