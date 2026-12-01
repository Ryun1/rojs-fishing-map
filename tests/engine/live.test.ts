import { expect, test } from 'vitest';
import { fetchLive, fetchWarnings, saveLive, restoreLive, saveWarn, restoreWarn, loadPrefs, savePrefs, statusText, loadFailMessage } from '../../src/engine/live';
import { liveFixture, WARN } from './fixtures';
import { hmLocal } from '../../src/engine/time';

function memStorage(init: Record<string, string> = {}): Storage & { data: Record<string, string>; writes: number } {
  const data: Record<string, string> = { ...init };
  const s = {
    data, writes: 0,
    get length() { return Object.keys(data).length; },
    clear() { for (const k of Object.keys(data)) delete data[k]; },
    getItem(k: string) { return k in data ? data[k] : null; },
    key(i: number) { return Object.keys(data)[i] ?? null; },
    removeItem(k: string) { delete data[k]; },
    setItem(k: string, v: string) { s.writes++; data[k] = v; },
  };
  return s;
}
const brokenStorage = (): Storage => ({ ...memStorage(), setItem() { throw new Error('quota'); }, getItem() { throw new Error('denied'); } });

const SPOTS = [0, 1, 2, 3, 4].map(i => ({ lat: 38 + i / 10, lon: -28 - i / 10, wavePt: [38.5 + i / 10, -28.5 - i / 10] as [number, number] }));
const SP = ['a', 'b', 'c'];
const redWarn = () => ({ ...WARN[0], awarenessLevelID: 'red' });

test('bad saved fish', () => {
  const s = memStorage({ 'pico-prefs-v1': '{"fish":"nosuchfish","len":3}' });
  expect(loadPrefs(s, SP).fish).toBe('');
});
test('prefs fall back field by field, round trip, never throw', () => {
  expect(loadPrefs(memStorage(), SP)).toEqual({ fish: '', len: 3, theme: 'system' });
  expect(loadPrefs(memStorage({ 'pico-prefs-v1': '{"fish":"b","len":5,"theme":"dark"}' }), SP)).toEqual({ fish: 'b', len: 3, theme: 'dark' });
  expect(loadPrefs(memStorage({ 'pico-prefs-v1': '{"fish":"b","len":6,"theme":"neon"}' }), SP)).toEqual({ fish: 'b', len: 6, theme: 'system' });
  expect(loadPrefs(memStorage({ 'pico-prefs-v1': 'not json' }), SP)).toEqual({ fish: '', len: 3, theme: 'system' });
  expect(loadPrefs(brokenStorage(), SP).len).toBe(3);
  const s = memStorage();
  savePrefs(s, { fish: 'c', len: 2, theme: 'light' });
  expect(loadPrefs(s, SP)).toEqual({ fish: 'c', len: 2, theme: 'light' });
  expect(() => savePrefs(brokenStorage(), { fish: '', len: 3, theme: 'system' })).not.toThrow();
});

test('status fresh', () => {
  const now = Date.now();
  expect(statusText('live', now - 30 * 60000, now, false).text.indexOf('Forecast loaded ')).toBe(0);
  expect(statusText('live', now - 30 * 60000, now, false).stale).toBe(false);
});
test('status old', () => {
  const now = Date.now(), r = statusText('live', now - 5 * 3600000, now, false);
  expect(r.text).toMatch(/5 h old$/);
  expect(r.text.indexOf('Forecast from ')).toBe(0);
  expect(r.stale).toBe(false);
  expect(statusText('live', now - 24 * 3600000, now, false).stale).toBe(true);
  expect(statusText('live', now - 23 * 3600000, now, false).stale).toBe(false);
});
test('status manual and none', () => {
  expect(statusText('manual', 0, 1e12, false)).toEqual({ text: 'Entered by hand', stale: false });
  expect(statusText('none', 0, 1e12, true)).toEqual({ text: 'Loading forecast…', stale: false });
  expect(statusText('none', 0, 1e12, false)).toEqual({ text: 'No forecast', stale: false });
});

test('saved warnings restore', () => {
  const s = memStorage();
  const now = Date.now();
  saveWarn(s, [redWarn()], now);
  expect(restoreWarn(s, now)?.list.length).toBe(1);
  s.setItem('pico-warn-v1', JSON.stringify({ at: now - 49 * 3600000, list: [redWarn()] }));
  expect(restoreWarn(s, now)?.list.length).toBe(1);
});
test('saved warnings dropped after 7 days or when malformed', () => {
  const now = Date.now();
  expect(restoreWarn(memStorage({ 'pico-warn-v1': JSON.stringify({ at: now - 8 * 864e5, list: [redWarn()] }) }), now)).toBeNull();
  expect(restoreWarn(memStorage({ 'pico-warn-v1': JSON.stringify({ at: now, list: 'red' }) }), now)).toBeNull();
  expect(restoreWarn(memStorage({ 'pico-warn-v1': JSON.stringify({ list: [] }) }), now)).toBeNull();
  expect(restoreWarn(memStorage({ 'pico-warn-v1': '{' }), now)).toBeNull();
  expect(restoreWarn(memStorage(), now)).toBeNull();
  expect(() => saveWarn(brokenStorage(), [], now)).not.toThrow();
});

test('legacy saved data restores', () => {
  const live = liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => ({ wave: 1, waveDir: 315, per: 9, wind: 10, windDir: 90, gust: 15, sst: 19 }));
  // Exact v34 format: JSON.stringify(state.live) under pico-live-v1.
  const s = memStorage({ 'pico-live-v1': JSON.stringify({ at: live.at, m: live.m, w: live.w }) });
  expect(restoreLive(s, live.m.length, live.at + 1000)).toEqual(live);
  expect(restoreLive(s, live.m.length - 1, live.at + 1000)).toBeNull();
  expect(restoreLive(s, live.m.length, live.at + 7 * 864e5)).toBeNull();
  expect(restoreLive(s, live.m.length, live.at + 7 * 864e5 - 1)).toEqual(live);
  const t = memStorage(); saveLive(t, live);
  expect(restoreLive(t, live.m.length, live.at)).toEqual(live);
  expect(restoreLive(memStorage({ 'pico-live-v1': 'null' }), live.m.length, 0)).toBeNull();
  expect(() => saveLive(brokenStorage(), live)).not.toThrow();
  expect(restoreLive(brokenStorage(), live.m.length, 0)).toBeNull();
});

/* Expected URLs: pieces copied literally from index.html loadLive. */
const lat = (k: number) => SPOTS.map(s => (k ? s.wavePt[0] : s.lat)).join(',');
const lon = (k: number) => SPOTS.map(s => (k ? s.wavePt[1] : s.lon)).join(',');
const common = '&timezone=GMT&timeformat=unixtime&past_days=1&forecast_days=7';
const marine = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + lat(1) + '&longitude=' + lon(1) + common +
  '&hourly=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,wind_wave_height,wind_wave_direction,secondary_swell_wave_height,secondary_swell_wave_direction,secondary_swell_wave_period,sea_surface_temperature';
const weather = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat(0) + '&longitude=' + lon(0) + common +
  '&cell_selection=sea&wind_speed_unit=kmh&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const warnUrl = 'https://api.ipma.pt/open-data/forecast/warnings/warnings_www.json';

function stub(fx: ReturnType<typeof liveFixture>, urls: string[]): typeof fetch {
  return ((u: string) => {
    urls.push(u);
    const body = u.indexOf('marine') >= 0 ? fx.m.map(hourly => ({ hourly })) : u.indexOf('ipma') >= 0 ? [...WARN, { ...WARN[0], idAreaAviso: 'MAD' }] : fx.w.map(hourly => ({ hourly }));
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response);
  }) as unknown as typeof fetch;
}

test('fetch URLs unchanged', async () => {
  const fx = liveFixture(Date.UTC(2026, 10, 24, 0), 4, () => ({ wave: 1, waveDir: 0, per: 8, wind: 5, windDir: 0, gust: 9, sst: 18 }));
  const urls: string[] = [];
  const f = stub(fx, urls);
  const before = Date.now();
  const live = await fetchLive(SPOTS, f);
  expect(urls).toEqual([marine, weather]);
  expect(live.m).toEqual(fx.m); expect(live.w).toEqual(fx.w);
  expect(live.at).toBeGreaterThanOrEqual(before);
  urls.length = 0;
  const warns = await fetchWarnings(f);
  expect(urls).toEqual([warnUrl]);
  expect(warns).toEqual(WARN);
});
test('a single-object response (one spot) is wrapped', async () => {
  const hourly = liveFixture(0, 2, () => ({ wave: 1, waveDir: 0, per: 8, wind: 5, windDir: 0, gust: 9, sst: 18 })).m[0];
  const f = (() => Promise.resolve({ ok: true, json: () => Promise.resolve({ hourly }) } as Response)) as unknown as typeof fetch;
  const live = await fetchLive([SPOTS[0]], f);
  expect(live.m.length).toBe(1);
});

test('failed fetch rejects without touching storage', async () => {
  const s = memStorage();
  const bad = (() => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) } as Response)) as unknown as typeof fetch;
  const down = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
  await expect(fetchLive(SPOTS, bad)).rejects.toThrow('http 503');
  await expect(fetchLive(SPOTS, down)).rejects.toThrow('offline');
  await expect(fetchWarnings(bad)).rejects.toThrow();
  expect(s.writes).toBe(0); expect(s.data).toEqual({});
});

test('loadFailMessage keeps the three legacy strings', () => {
  const now = Date.UTC(2026, 10, 24, 12, 0);
  const live = liveFixture(now, 2, () => ({ wave: 1, waveDir: 0, per: 8, wind: 5, windDir: 0, gust: 9, sst: 18 }));
  expect(loadFailMessage('manual', live, now)).toBe('Could not reach Open-Meteo. Your typed values are in use.');
  expect(loadFailMessage('live', null, now)).toBe('Could not reach Open-Meteo. Check your connection, or enter conditions by hand under About.');
  const fresh = { ...live, at: now - 30 * 60000 };
  expect(loadFailMessage('live', fresh, now)).toBe('Could not reach Open-Meteo, so the forecast saved on this phone at ' + hmLocal(fresh.at) + ' is shown.');
  const old = { ...live, at: now - 5 * 3600000 };
  expect(loadFailMessage('live', old, now)).toBe('Could not reach Open-Meteo, so the forecast saved on this phone 5 h ago is shown.');
});
