import type { Live, MarineHourly, WeatherHourly, Warning } from '../../src/engine/conditions';
import { SPOTS } from '../../src/engine/data';

export type FixtureVals = { wave: number; waveDir: number; per: number; wind: number; windDir: number; gust: number; sst: number };

/* Port of legacy liveFixture (tests/forecast.test.js): one entry per spot, hourly from startUtcMs. `at` is fixed for determinism. */
export function liveFixture(startUtcMs: number, hours: number, fn: (spot: number, hour: number) => FixtureVals): Live {
  const m: MarineHourly[] = [], w: WeatherHourly[] = [], t0 = startUtcMs / 1000;
  for (let s = 0; s < SPOTS.length; s++) {
    const mm: MarineHourly = { time: [], wave_height: [], wave_direction: [], wave_period: [], swell_wave_height: [], swell_wave_direction: [], swell_wave_period: [], wind_wave_height: [], wind_wave_direction: [], secondary_swell_wave_height: [], secondary_swell_wave_direction: [], secondary_swell_wave_period: [], sea_surface_temperature: [] };
    const ww: WeatherHourly = { time: [], wind_speed_10m: [], wind_direction_10m: [], wind_gusts_10m: [] };
    for (let h = 0; h < hours; h++) {
      const v = fn(s, h), t = t0 + h * 3600;
      mm.time.push(t); mm.wave_height.push(v.wave); mm.wave_direction.push(v.waveDir); mm.wave_period.push(v.per);
      mm.swell_wave_height.push(v.wave); mm.swell_wave_direction.push(v.waveDir); mm.swell_wave_period.push(v.per);
      mm.secondary_swell_wave_height!.push(null); mm.secondary_swell_wave_direction!.push(null); mm.secondary_swell_wave_period!.push(null);
      mm.wind_wave_height.push(0); mm.wind_wave_direction.push(v.windDir); mm.sea_surface_temperature.push(v.sst);
      ww.time.push(t); ww.wind_speed_10m.push(v.wind); ww.wind_direction_10m.push(v.windDir); ww.wind_gusts_10m.push(v.gust);
    }
    m.push(mm); w.push(ww);
  }
  return { at: Date.UTC(2026, 10, 24, 9), m, w };
}

export const WARN: Warning[] = [{ awarenessLevelID: 'yellow', awarenessTypeName: 'Agitação Marítima', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: '2026-11-26T00:00:00' }];

export const FIXTURES: Record<string, FixtureVals> = {
  calm: { wave: 0.2, waveDir: 315, per: 8, wind: 8, windDir: 90, gust: 12, sst: 19 },
  mid: { wave: 1.0, waveDir: 315, per: 9, wind: 30, windDir: 225, gust: 45, sst: 19 },
  rough: { wave: 2.5, waveDir: 315, per: 10, wind: 50, windDir: 0, gust: 70, sst: 19 },
  long: { wave: 1.6, waveDir: 315, per: 14, wind: 8, windDir: 90, gust: 12, sst: 19 },
};
/* mid_warn is mid with WARN. */
export const FIXTURE_NAMES = ['calm', 'mid', 'rough', 'long', 'mid_warn'] as const;
export function fixtureLive(name: string): { live: Live; warnings: Warning[] } {
  const v = name === 'mid_warn' ? FIXTURES.mid : FIXTURES[name];
  return { live: liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => v), warnings: name === 'mid_warn' ? WARN : [] };
}
export const TIMES = [[0, 30], [6, 0], [7, 45], [12, 0], [18, 30], [23, 30]].map(([h, m]) => Date.UTC(2026, 10, 24, h, m));
