import { beforeEach, expect, test, vi } from 'vitest';
import { app, condCtx, DEFAULT_MANUAL, io, refresh, restore, setNow, setPrefs, setWhen, shortStatus, useForecast, useManual } from '../../src/ui/store.svelte';
import { LIVE_KEY, PREFS_KEY, WARN_KEY } from '../../src/engine/live';
import { SPOTS } from '../../src/engine/data';
import { FIXTURES, liveFixture, WARN } from '../engine/fixtures';

function memStorage(init: Record<string, string> = {}): Storage & { data: Record<string, string> } {
  const data: Record<string, string> = { ...init };
  return {
    data,
    get length() { return Object.keys(data).length; },
    clear() { for (const k of Object.keys(data)) delete data[k]; },
    getItem(k: string) { return k in data ? data[k] : null; },
    key(i: number) { return Object.keys(data)[i] ?? null; },
    removeItem(k: string) { delete data[k]; },
    setItem(k: string, v: string) { data[k] = v; },
  };
}
const json = (body: unknown): Response => ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;
const T12 = Date.UTC(2026, 10, 24, 12);
const calm = () => liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.calm);
const redWarn = () => ({ ...WARN[0], awarenessLevelID: 'red' });
/* Serves the calm fixture for both Open-Meteo calls and an empty warning list, like legacy 'auto load keeps manual'. */
function onlineFetch(warnings: unknown[] = []): typeof fetch {
  const fx = calm();
  return ((u: string) => Promise.resolve(json(
    u.indexOf('marine-api') >= 0 ? fx.m.map(x => ({ hourly: x })) : u.indexOf('api.open-meteo') >= 0 ? fx.w.map(x => ({ hourly: x })) : warnings,
  ))) as typeof fetch;
}
const offlineFetch = (() => Promise.reject(new Error('offline'))) as typeof fetch;

let storage: ReturnType<typeof memStorage>;
beforeEach(() => {
  storage = memStorage();
  io.storage = () => storage;
  io.fetch = offlineFetch;
  Object.assign(app, { source: 'live', live: null, warn: null, warnAt: null, loading: false, loadMsg: null, loadFailed: false, tideOverride: null,
    fish: '', len: 3, gps: null, theme: 'system', spot: 'madalena', manual: { ...DEFAULT_MANUAL } });
  setWhen(T12);
  app.now = T12;
});

test('defaults match the legacy form', () => {
  expect(app.manual).toEqual({ sst: 19, waveH: 1.8, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 });
  expect(app.len).toBe(3);
});

test('condCtx carries the source, values and warnings', () => {
  app.live = calm(); app.warn = [redWarn()];
  const c = condCtx();
  expect(c.source).toBe('live');
  expect(c.live).toBe(app.live);
  expect(c.warnings).toHaveLength(1);
  app.warn = null;
  expect(condCtx().warnings).toEqual([]);
});

test('setWhen stops following now; setNow follows it on the minute', () => {
  setWhen(T12 + 30 * 60000);
  expect(app.followNow).toBe(false);
  expect(app.when).toBe(T12 + 30 * 60000);
  setNow(T12 + 95000);
  expect(app.followNow).toBe(true);
  expect(app.when).toBe(T12 + 60000);
});

test('stale class', () => {
  app.live = { ...calm(), at: T12 - 30 * 3600000 };
  expect(app.status.stale).toBe(true);
  expect(app.status.text).toMatch(/^Forecast from \w{3} \d\d:\d\d, 30 h old$/);
  app.live = { ...calm(), at: T12 - 20 * 60000 };
  expect(app.status.stale).toBe(false);
  expect(app.status.text).toMatch(/^Forecast loaded \d\d:\d\d$/);
  app.source = 'manual';
  expect(app.status).toEqual({ text: 'Entered by hand', stale: false });
});

test('restored red warning makes every spot unsafe', () => {
  storage.setItem(LIVE_KEY, JSON.stringify({ ...calm(), at: T12 - 3600000 }));
  storage.setItem(WARN_KEY, JSON.stringify({ at: T12 - 50 * 3600000, list: [redWarn()] }));
  restore(T12);
  expect(app.live).not.toBeNull();
  expect(app.warn).toHaveLength(1);
  expect(app.ranked).toHaveLength(SPOTS.length);
  app.ranked.forEach(x => expect(x.level).toBe(3));
  app.conds.forEach(c => expect(c.rating?.level).toBe(3));
});

test('restore reads prefs, including the theme', () => {
  storage.setItem(PREFS_KEY, JSON.stringify({ fish: 'sargo', len: 6, theme: 'dark' }));
  restore(T12);
  expect([app.fish, app.len, app.theme]).toEqual(['', 6, 'dark']);
  setPrefs({ theme: 'light' });
  expect(JSON.parse(storage.getItem(PREFS_KEY) ?? '{}')).toEqual({ fish: '', len: 6, theme: 'light' });
});

test('explicit failed load switches back to the saved forecast', async () => {
  app.live = calm(); app.source = 'manual'; app.tideOverride = 'high';
  io.fetch = offlineFetch;
  await refresh(true);
  expect(app.source).toBe('live');
  expect(app.tideOverride).toBeNull();
  expect(app.loading).toBe(false);
  expect(app.loadMsg).toContain('saved on this phone');
  expect(app.loadFailed).toBe(true);
  app.source = 'manual';
  await refresh(false);
  expect(app.source).toBe('manual');
  expect(app.loadMsg).toBe('Could not reach Open-Meteo. Your typed values are in use.');
});

test('failed load with nothing saved says how to carry on', async () => {
  io.fetch = offlineFetch;
  await refresh(false);
  expect(app.loadMsg).toBe('Could not reach Open-Meteo. Check your connection, or enter conditions by hand under About.');
  expect(app.status.text).toBe('No forecast');
});

test('auto load keeps manual', async () => {
  io.fetch = onlineFetch();
  app.source = 'manual'; app.tideOverride = 'low';
  await refresh(false);
  expect(app.source).toBe('manual');
  expect(app.tideOverride).toBe('low');
  expect(app.live).not.toBeNull();
  expect(app.loadMsg).toBeNull();
  await refresh(true);
  expect(app.source).toBe('live');
  expect(app.tideOverride).toBeNull();
  expect(app.loadMsg).toBe('Forecast updated: wind and waves for the next 7 days.');
  expect(storage.getItem(LIVE_KEY)).not.toBeNull();
});

test('warnings load on their own and their failure is swallowed', async () => {
  io.fetch = onlineFetch([redWarn(), { ...redWarn(), idAreaAviso: 'AOC' }]);
  await refresh(false);
  await vi.waitFor(() => expect(app.warn).toHaveLength(1));
  expect(app.warnAt).not.toBeNull();
  expect(JSON.parse(storage.getItem(WARN_KEY) ?? '{}').list).toHaveLength(1);
  const fx = calm();
  io.fetch = ((u: string) => u.indexOf('ipma') >= 0 ? Promise.reject(new Error('down'))
    : Promise.resolve(json(u.indexOf('marine-api') >= 0 ? fx.m.map(x => ({ hourly: x })) : fx.w.map(x => ({ hourly: x }))))) as typeof fetch;
  await refresh(true);
  expect(app.loadMsg).toBe('Forecast updated: wind and waves for the next 7 days.');
  expect(app.warn).toHaveLength(1);
});

test('week is null in manual mode and a week of days otherwise', () => {
  app.live = calm(); app.now = T12;
  expect(app.week).toHaveLength(7);
  useManual();
  expect(app.source).toBe('manual');
  expect(app.week).toBeNull();
  app.tideOverride = 'high';
  useForecast();
  expect(app.source).toBe('live');
  expect(app.tideOverride).toBeNull();
  expect(app.week).toHaveLength(7);
});

test('a load already in flight makes refresh do nothing', async () => {
  const f = vi.fn(onlineFetch());
  io.fetch = f as unknown as typeof fetch;
  app.loading = true;
  await refresh(true);
  expect(f).not.toHaveBeenCalled();
  expect(app.loadMsg).toBeNull();
  app.loading = false;
  await refresh(true);
  expect(f).toHaveBeenCalledTimes(3);
  expect(app.loadFailed).toBe(false);
});

test('the pill has a short form of the status', () => {
  const at = T12 - 20 * 60000;
  expect(shortStatus('live', { ...calm(), at }, T12, false)).toMatch(/^Forecast \d\d:\d\d$/);
  expect(shortStatus('live', { ...calm(), at: T12 - 30 * 3600000 }, T12, false)).toBe('Forecast 30 h old');
  expect(shortStatus('manual', calm(), T12, false)).toBe('Your values');
  expect(shortStatus('live', null, T12, true)).toBe('Loading…');
  expect(shortStatus('live', null, T12, false)).toBe('No forecast');
  app.live = { ...calm(), at };
  expect(app.statusShort).toBe(shortStatus('live', app.live, app.now, false));
});

test('a fetch that throws synchronously cannot leave the load stuck', async () => {
  io.fetch = (() => { throw new Error('blocked'); }) as typeof fetch;
  await expect(refresh(true)).resolves.toBeUndefined();
  expect(app.loading).toBe(false);
  expect(app.loadFailed).toBe(true);
});

test('a saved fish preference is ignored on restore', () => {
  storage.setItem(PREFS_KEY, '{"fish":"sargo","len":4,"theme":"dark"}');
  restore();
  expect(app.fish).toBe('');
  expect(app.len).toBe(4);
  expect(app.theme).toBe('dark');
  setPrefs({ len: 2 });
  expect(JSON.parse(storage.data[PREFS_KEY]).fish).toBe('');
});
