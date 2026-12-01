import { bftKmh, compass16, exposure, F, lerpDir, windRel } from './geo';
import { phaseOf, sunTimes } from './sky';
import { LEVELS, limitsFor, rate, surgeFactor } from './rating';
import { tideAt } from './tide';
import type { Phase, Spot, Tide, When } from './types';

/* One spot's hourly series from the marine service (times are UTC seconds). */
export type MarineHourly = {
  time: number[];
  wave_height: (number | null)[];
  wave_direction: (number | null)[];
  wave_period: (number | null)[];
  swell_wave_height: (number | null)[];
  swell_wave_direction: (number | null)[];
  swell_wave_period: (number | null)[];
  wind_wave_height: (number | null)[];
  wind_wave_direction: (number | null)[];
  /* Absent in forecasts saved before the secondary swell was requested. */
  secondary_swell_wave_height?: (number | null)[];
  secondary_swell_wave_direction?: (number | null)[];
  secondary_swell_wave_period?: (number | null)[];
  sea_surface_temperature: (number | null)[];
};
export type WeatherHourly = {
  time: number[];
  wind_speed_10m: (number | null)[];
  wind_direction_10m: (number | null)[];
  wind_gusts_10m: (number | null)[];
};
/* The shape of pico-live-v1. */
export type Live = { at: number; m: MarineHourly[]; w: WeatherHourly[] };

export type Warning = { awarenessLevelID: string; awarenessTypeName: string; idAreaAviso: string; startTime: string; endTime: string };

/* Hand-entered values: wind as a Beaufort force 0 to 12. */
export type ManualValues = { sst: number | null; waveH: number | null; waveDir: number; wavePer: number | null; windF: number; windDir: number };

export type CondCtx = {
  source: 'live' | 'manual';
  live: Live | null;
  manual: ManualValues | null;
  warnings: Warning[];
  gps: { lat: number; lon: number } | null;
};

/* Open-sea values for a spot at a time. Fields the service can omit are typed as it returns them. */
export type Raw = {
  src: 'live' | 'manual';
  waveH: number | null;
  waveDir: number | null;
  wavePer: number | null;
  swellH: number | null;
  swellDir: number | null;
  swellPer: number | null;
  windWaveH: number | null;
  windWaveDir: number | null;
  swell2H: number | null;
  swell2Dir: number | null;
  swell2Per: number | null;
  sst: number | null;
  wind: number;
  windDir: number | null;
  gust: number | null;
};

export type Rating = { level: 0 | 1 | 2 | 3; label: string; why: string[]; ok: string };

export type Cond = {
  raw: Raw | null;
  sun: { rise: number; set: number };
  phase: Phase;
  night: boolean;
  rating: Rating | null;
  tide: Tide | null;
  swellH?: number;
  swellDir?: number | null;
  swellPer?: number | null;
  exposure?: number;
  rel?: string;
  eff?: number;
  /* Period of the component (primary swell, secondary swell) contributing most; null when wind sea leads. */
  effPer?: number | null;
  /* Surge-adjusted height over eff (each wave train scaled by its own period; at least 1), and the longest period
     among the trains that are scaled (null when none is). Used by the rating only. */
  surge?: number;
  surgePer?: number | null;
};
/* A Cond that has a forecast behind it. */
export type RatedCond = Cond & { raw: Raw; rating: Rating; swellH: number; exposure: number; rel: string; eff: number; effPer: number | null; surge: number; surgePer: number | null };

/* An hourly value, or null when the series is missing (old saved forecast) or has no entry. */
function at(a: (number | null)[] | undefined, i: number): number | null {
  return a && a[i] != null ? a[i] : null;
}

/* A number between hours i0 and i1 (f of the way); if either hour is missing, the nearer hour's value. */
function mix(a: (number | null)[] | undefined, i0: number, i1: number, f: number): number | null {
  const v0 = at(a, i0), v1 = at(a, i1);
  if (v0 != null && v1 != null) return v0 + (v1 - v0) * f;
  return f < 0.5 ? v0 : v1;
}
function mixDir(a: (number | null)[] | undefined, i0: number, i1: number, f: number): number | null {
  const v0 = at(a, i0), v1 = at(a, i1);
  if (v0 != null && v1 != null) return lerpDir(v0, v1, f);
  return f < 0.5 ? v0 : v1;
}

/* Open-sea values at a UTC time, interpolated linearly between the two surrounding forecast hours (directions the
   short way round). Nothing before the first hour or after the last. */
export function rawFor(spot: Spot, i: number, utc: number, ctx: CondCtx): Raw | null {
  const L = ctx.live;
  if (ctx.source !== 'manual' && L && L.m[i] && L.w[i]) {
    const m = L.m[i], w = L.w[i];
    const mx = (utc / 1000 - m.time[0]) / 3600, wx = (utc / 1000 - w.time[0]) / 3600;
    const m0 = Math.floor(mx), w0 = Math.floor(wx), mf = mx - m0, wf = wx - w0;
    if (m0 >= 0 && (mf === 0 ? m0 < m.time.length : m0 + 1 < m.time.length) &&
        w0 >= 0 && (wf === 0 ? w0 < w.time.length : w0 + 1 < w.time.length)) {
      const m1 = mf === 0 ? m0 : m0 + 1, w1 = wf === 0 ? w0 : w0 + 1;
      const wave = mix(m.wave_height, m0, m1, mf), wind = mix(w.wind_speed_10m, w0, w1, wf);
      if (wave != null && wind != null) {
        return { src: 'live', waveH: wave, waveDir: mixDir(m.wave_direction, m0, m1, mf), wavePer: mix(m.wave_period, m0, m1, mf),
          swellH: mix(m.swell_wave_height, m0, m1, mf), swellDir: mixDir(m.swell_wave_direction, m0, m1, mf), swellPer: mix(m.swell_wave_period, m0, m1, mf),
          windWaveH: mix(m.wind_wave_height, m0, m1, mf), windWaveDir: mixDir(m.wind_wave_direction, m0, m1, mf),
          swell2H: mix(m.secondary_swell_wave_height, m0, m1, mf), swell2Dir: mixDir(m.secondary_swell_wave_direction, m0, m1, mf),
          swell2Per: mix(m.secondary_swell_wave_period, m0, m1, mf), sst: mix(m.sea_surface_temperature, m0, m1, mf),
          wind, windDir: mixDir(w.wind_direction_10m, w0, w1, wf), gust: mix(w.wind_gusts_10m, w0, w1, wf) };
      }
    }
  }
  /* Outside the loaded forecast there is nothing: hand-entered values only count once chosen (manual). */
  if (ctx.source !== 'manual' || !ctx.manual) return null;
  const mv = ctx.manual;
  if (mv.waveH == null) return null;
  return { src: 'manual', waveH: mv.waveH, waveDir: mv.waveDir, wavePer: mv.wavePer,
    swellH: mv.waveH, swellDir: mv.waveDir, swellPer: mv.wavePer, windWaveH: 0, windWaveDir: null,
    swell2H: null, swell2Dir: null, swell2Per: null,
    sst: mv.sst, wind: bftKmh(mv.windF), windDir: mv.windDir, gust: bftKmh(Math.min(12, mv.windF + 1)) };
}

/* IPMA warning times are taken as UTC. This is inferred, not documented for warnings: the general note on
   api.ipma.pt says its data are "apresentadas em horas UTC" (that note is in the intro about forecasts; the warnings
   section names no zone). The live feed agrees: on 2026-12-01 warnings_www.json, last modified 13:15 GMT, held
   stamps of 12:46 to 12:57 for mainland and Azores areas alike, which rules out Azores time (it would be in the
   future). Winter data cannot tell UTC from Lisbon time, so a summer check against ipma.pt is still open.
   A string that already carries 'Z' or an offset is parsed as is. Returns NaN when unparseable or missing. */
export function warnUtc(s: string | null | undefined): number {
  if (!s) return NaN;
  return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z');
}

/* Fail safe: an unparseable start counts as already started, an unparseable end as not yet ended. */
export function activeWarnings(warnings: Warning[] | null, when: When | null): Warning[] {
  if (!warnings || !when) return [];
  return warnings.filter((w) => {
    if (!w.awarenessLevelID || w.awarenessLevelID === 'green' || !/Agita|Vento|Trovoada/.test(w.awarenessTypeName)) return false;
    const st = warnUtc(w.startTime), en = warnUtc(w.endTime);
    return !(st > when.utc) && !(when.utc >= en);
  });
}

/* Everything for one spot at one moment. Light and tide are always there; raw and rating are null when there is no forecast.
   opt.noTide skips the tide (the week view needs only the rating). */
export function spotCond(spot: Spot, i: number, when: When, ctx: CondCtx, opt?: { noTide?: boolean }): Cond {
  const sun = sunTimes(when.y, when.month, when.d, spot.lat, spot.lon);
  const phase = phaseOf(when.t, sun.rise, sun.set);
  const c: Cond = { raw: rawFor(spot, i, when.utc, ctx), sun, phase, night: phase === 'night', rating: null,
    tide: opt && opt.noTide ? null : tideAt(when.utc, spot.tideLag) };
  const r = c.raw;
  if (!r) return c;
  const sH = (r.swellH != null ? r.swellH : r.waveH) as number, sD = r.swellH != null ? r.swellDir : r.waveDir;
  const sP = r.swellH != null ? (r.swellPer || r.wavePer) : r.wavePer;
  const fs = exposure(spot, sD, false, sP), fw = exposure(spot, r.windWaveDir, true);
  c.swellH = sH; c.swellDir = sD; c.swellPer = sP; c.exposure = fs; c.rel = windRel(spot, r.windDir);
  /* Energy adds in squares: primary swell, secondary swell and wind sea each by their own exposure. Wave height the
     components do not explain is counted at 0.6 (the shore's average exposure) rather than dropped. */
  const s2H = r.swell2H || 0, wwH = r.windWaveH || 0, f2 = exposure(spot, r.swell2Dir, false, r.swell2Per);
  const parts = [{ v: sH * fs, per: sP }, { v: s2H * f2, per: r.swell2Per }, { v: wwH * fw, per: null as number | null }];
  const resid = Math.max(0, (r.waveH as number) ** 2 - sH ** 2 - s2H ** 2 - wwH ** 2) * 0.36;
  c.eff = Math.sqrt(parts.reduce((a, p) => a + p.v * p.v, 0) + resid);
  const top = parts.reduce((a, p) => (p.v > a.v ? p : a), parts[0]);
  c.effPer = top.v > 0 ? top.per : sP;
  /* Each train surges by its own period (wind sea and the unexplained part are not scaled). */
  const SL = limitsFor(spot);
  const sq = parts.reduce((a, p) => a + (p.v * surgeFactor(p.per, SL)) ** 2, 0) + resid;
  c.surge = c.eff > 0 ? Math.max(1, Math.sqrt(sq) / c.eff) : 1;
  c.surgePer = parts.reduce<number | null>((a, p) => (p.v > 0 && p.per != null && surgeFactor(p.per, SL) > 1 && (a == null || p.per > a) ? p.per : a), null);
  c.rating = rate(spot, c as RatedCond, activeWarnings(ctx.warnings, when));
  return c;
}

export function condSummary(c: RatedCond): string {
  const r = c.raw;
  return c.eff.toFixed(1) + ' m here · Wind ' + F(r.wind) + ' ' + compass16(r.windDir as number) + (r.gust ? ', gusts ' + F(r.gust) : '') + ' · ' +
    'Sea ' + c.swellH.toFixed(1) + ' m ' + compass16(c.swellDir as number) + (c.swellPer ? ' ' + Math.round(c.swellPer) + ' s' : '');
}

export { LEVELS, limitsFor, rate };
