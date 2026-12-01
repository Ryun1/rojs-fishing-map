import { LIMITS } from './data';
import { bft } from './geo';
import type { RatedCond, Rating, Warning } from './conditions';
import type { Limits, Spot } from './types';

export const LEVELS = ['Good', 'Fair', 'Poor', 'Unsafe'];

export function limitsFor(spot: Spot): Limits {
  return { ...LIMITS, ...(spot.limits || {}) };
}

export function rate(spot: Spot, c: RatedCond, warns: Warning[]): Rating {
  const L = limitsFor(spot), cut = c.night ? L.nightWaveCut : 0, r = c.raw;
  let level = 0;
  const why: [number, string][] = [];
  const dark = c.night ? ' after dark' : '';
  const e = Math.round(c.eff * 10) / 10, on = c.rel === 'onshore', gust = r.gust || 0;
  const hit = (lv: number, text: string): void => { if (lv > level) level = lv; why.push([lv, text]); };
  const f1 = (x: number): string => (Math.round(x * 10) / 10).toFixed(1);
  const per = c.swellPer as number;
  if (e >= L.unsafeWave - cut) hit(3, 'Waves about ' + f1(e) + ' m here; the Unsafe limit is ' + f1(L.unsafeWave - cut) + ' m' + dark + '.');
  else if (per >= L.longPeriod && e >= L.unsafeWaveLong - cut) hit(3, 'Long swell (' + Math.round(per) + ' s) surges up the rocks: ' + f1(e) + ' m here, limit ' + f1(L.unsafeWaveLong - cut) + ' m for swell of ' + L.longPeriod + ' s or more' + dark + '.');
  else if (e >= L.poorWave - cut) hit(2, 'Waves about ' + f1(e) + ' m here; Poor from ' + f1(L.poorWave - cut) + ' m' + dark + '.');
  else if (e >= L.fairWave - cut) hit(1, 'Waves about ' + f1(e) + ' m here; Fair from ' + f1(L.fairWave - cut) + ' m' + dark + '.');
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
    ok: 'Waves about ' + f1(e) + ' m here and wind force ' + bft(r.wind) + ' are under every limit' + dark + '.' };
}
