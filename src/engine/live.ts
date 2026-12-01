/* Forecast loading, saving and status. The engine's one module allowed to do I/O, and only through the fetch and Storage it is given. */
import type { Live, MarineHourly, WeatherHourly, Warning } from './conditions';
import { hmLocal } from './time';

export const LIVE_KEY = 'pico-live-v1';
export const WARN_KEY = 'pico-warn-v1';
export const PREFS_KEY = 'pico-prefs-v1';
/* Saved forecasts and warnings are kept 7 days; each warning's own times still filter it. */
export const KEEP_MS = 7 * 864e5;
const LENS = [1, 2, 3, 4, 6] as const;

export type Len = 1 | 2 | 3 | 4 | 6;
export type Prefs = { fish: string; len: Len; theme: 'system' | 'light' | 'dark' };
export type LiveSpot = { lat: number; lon: number; wavePt: readonly [number, number] };

function get(f: typeof fetch, u: string): Promise<unknown> {
  return f(u).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json() as Promise<unknown>; });
}

export function fetchLive(spots: readonly LiveSpot[], f: typeof fetch): Promise<Live> {
  const lat = (k: number) => spots.map(s => (k ? s.wavePt[0] : s.lat)).join(',');
  const lon = (k: number) => spots.map(s => (k ? s.wavePt[1] : s.lon)).join(',');
  const common = '&timezone=GMT&timeformat=unixtime&past_days=1&forecast_days=7';
  const marine = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + lat(1) + '&longitude=' + lon(1) + common +
    '&hourly=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,wind_wave_height,wind_wave_direction,secondary_swell_wave_height,secondary_swell_wave_direction,secondary_swell_wave_period,sea_surface_temperature';
  const weather = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat(0) + '&longitude=' + lon(0) + common +
    '&cell_selection=sea&wind_speed_unit=kmh&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m';
  return Promise.all([get(f, marine), get(f, weather)]).then(res => {
    const m = ([] as { hourly: MarineHourly }[]).concat(res[0] as { hourly: MarineHourly }[]);
    const w = ([] as { hourly: WeatherHourly }[]).concat(res[1] as { hourly: WeatherHourly }[]);
    return { at: Date.now(), m: m.map(x => x.hourly), w: w.map(x => x.hourly) };
  });
}

export function fetchWarnings(f: typeof fetch): Promise<Warning[]> {
  return get(f, 'https://api.ipma.pt/open-data/forecast/warnings/warnings_www.json').then(j => (j as Warning[]).filter(w => w.idAreaAviso === 'ACE'));
}

/* Storage can throw (quota, private mode): saving never does, restoring falls back to nothing. */
function read(s: Storage, key: string): unknown {
  try { return JSON.parse(s.getItem(key) || 'null'); } catch { return null; }
}
function write(s: Storage, key: string, v: unknown): void {
  try { s.setItem(key, JSON.stringify(v)); } catch { /* quota or private mode */ }
}

export function saveLive(s: Storage, live: Live): void { write(s, LIVE_KEY, live); }
export function restoreLive(s: Storage, spotCount: number, nowMs: number): Live | null {
  const j = read(s, LIVE_KEY) as Live | null;
  return j && j.m && j.m.length === spotCount && nowMs - j.at < KEEP_MS ? j : null;
}

export function saveWarn(s: Storage, list: Warning[], nowMs: number): void { write(s, WARN_KEY, { at: nowMs, list }); }
export function restoreWarn(s: Storage, nowMs: number): { list: Warning[]; at: number } | null {
  const j = read(s, WARN_KEY) as { list?: unknown; at?: unknown } | null;
  return j && Array.isArray(j.list) && typeof j.at === 'number' && nowMs - j.at < KEEP_MS ? { list: j.list as Warning[], at: j.at } : null;
}

export function loadPrefs(s: Storage, speciesIds: readonly string[]): Prefs {
  const j = (read(s, PREFS_KEY) || {}) as { fish?: unknown; len?: unknown; theme?: unknown };
  const len = LENS.find(n => n === j.len);
  return {
    fish: typeof j.fish === 'string' && speciesIds.indexOf(j.fish) >= 0 ? j.fish : '',
    len: len ?? 3,
    theme: j.theme === 'light' || j.theme === 'dark' ? j.theme : 'system',
  };
}
export function savePrefs(s: Storage, p: Prefs): void { write(s, PREFS_KEY, p); }

export function statusText(source: 'live' | 'manual' | 'none', liveAt: number, nowMs: number, loading: boolean): { text: string; stale: boolean } {
  if (source === 'live') {
    const age = (nowMs - liveAt) / 60000, stale = nowMs - liveAt >= 24 * 3600000;
    if (age < 90) return { text: 'Forecast loaded ' + hmLocal(liveAt), stale };
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Atlantic/Azores', weekday: 'short' }).format(new Date(liveAt));
    return { text: 'Forecast from ' + day + ' ' + hmLocal(liveAt) + ', ' + Math.round(age / 60) + ' h old', stale };
  }
  if (source === 'manual') return { text: 'Entered by hand', stale: false };
  return { text: loading ? 'Loading forecast…' : 'No forecast', stale: false };
}

/* The message after a failed load; `source` is the source in use once the failure is handled (live if a saved forecast exists). */
export function loadFailMessage(source: 'live' | 'manual' | 'none', live: Live | null, nowMs: number): string {
  if (source === 'manual') return 'Could not reach Open-Meteo. Your typed values are in use.';
  if (!live) return 'Could not reach Open-Meteo. Check your connection, or enter conditions by hand under About.';
  const ageMin = (nowMs - live.at) / 60000;
  return 'Could not reach Open-Meteo, so the forecast saved on this phone ' + (ageMin < 90 ? 'at ' + hmLocal(live.at) : Math.round(ageMin / 60) + ' h ago') + ' is shown.';
}
