import { azOffsetMin } from './time';
import { clamp } from './geo';
import { tideRange } from './tide';
import type { Phase } from './types';

/** Sunrise and sunset in minutes after local (Azores) midnight. */
export function sunTimes(y: number, m: number, d: number, lat: number, lon: number): { rise: number; set: number } {
  const off = azOffsetMin(new Date(Date.UTC(y, m - 1, d, 12)));
  const doy = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (doy - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const de = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const la = lat * Math.PI / 180;
  const c = Math.cos(90.833 * Math.PI / 180) / (Math.cos(la) * Math.cos(de)) - Math.tan(la) * Math.tan(de);
  const ha = Math.acos(clamp(c, -1, 1)) * 180 / Math.PI;
  return { rise: 720 - 4 * (lon + ha) - eq + off, set: 720 - 4 * (lon - ha) - eq + off };
}

/* Spring and neap come from the predicted Horta tidal range of the local day, so they lag the moon and follow perigee.
   Calibrated on the 60 days from 2026-11-01: range 0.48 to 1.34 m, 25th percentile 0.80, 75th 1.07; the starting
   thresholds 1.05 and 0.75 m give 17 spring and 14 neap days of 60 (about a quarter each), so they stay. */
const SPRING_RANGE = 1.05, NEAP_RANGE = 0.75;

export function moonInfo(y: number, m: number, d: number): string {
  const syn = 29.530588;
  const jd = Date.UTC(y, m - 1, d, 12) / 864e5 + 2440587.5;
  const age = (((jd - 2451550.1) % syn) + syn) % syn;
  const lit = Math.round((1 - Math.cos(2 * Math.PI * age / syn)) / 2 * 100);
  const names: [number, string][] = [[1.85, 'New moon'], [5.54, 'Waxing crescent'], [9.23, 'First quarter'], [12.92, 'Waxing gibbous'], [16.61, 'Full moon'], [20.3, 'Waning gibbous'], [23.99, 'Last quarter'], [27.68, 'Waning crescent'], [99, 'New moon']];
  const name = names.filter((n) => age < n[0])[0][1];
  const range = tideRange(y, m, d);
  const tides = range >= SPRING_RANGE ? 'spring tides, larger tidal range' : (range <= NEAP_RANGE ? 'neap tides, smaller tidal range' : 'mid-range tides');
  return name + ', ' + lit + '% lit, ' + tides;
}

export function phaseOf(t: number, sr: number, ss: number): Phase {
  if (t >= sr - 60 && t <= sr + 90) return 'dawn';
  if (t >= ss - 90 && t <= ss + 60) return 'dusk';
  if (t < sr - 60 || t > ss + 60) return 'night';
  return 'day';
}
