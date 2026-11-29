import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { app, boot, io } from '../../src/ui/store.svelte';
import { LIVE_KEY } from '../../src/engine/live';
import { FIXTURES, liveFixture } from '../engine/fixtures';

const NOW = Date.UTC(2026, 10, 24, 12);
const calm = (at: number) => ({ ...liveFixture(Date.UTC(2026, 10, 24, 0), 48, () => FIXTURES.calm), at });

/* A fake document, navigator and caches: enough for boot() in Node. */
type Listener = () => void;
let listeners: Map<string, Set<Listener>>;
let doc: { hidden: boolean; documentElement: { setAttribute: () => void; removeAttribute: () => void }; addEventListener: (t: string, f: Listener) => void; removeEventListener: (t: string, f: Listener) => void };
let cacheDelete: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;
let saved: Record<string, string>;
let stop: (() => void) | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  listeners = new Map();
  doc = {
    hidden: false,
    documentElement: { setAttribute: () => {}, removeAttribute: () => {} },
    addEventListener: (t, f) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t)!.add(f); },
    removeEventListener: (t, f) => { listeners.get(t)?.delete(f); },
  };
  cacheDelete = vi.fn(() => Promise.resolve(true));
  const caches = { keys: () => Promise.resolve(['pico-fc-v12', 'pico-fc-v13', 'workbox-precache-v2', 'other-pico-fc-x']), delete: cacheDelete };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('caches', caches);
  vi.stubGlobal('window', { caches });
  saved = {};
  io.storage = () => ({
    get length() { return Object.keys(saved).length; }, clear() { saved = {}; }, key: () => null,
    getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => { saved[k] = v; }, removeItem: (k: string) => { delete saved[k]; },
  });
  fetchMock = vi.fn(() => Promise.reject(new Error('offline')));
  io.fetch = fetchMock as unknown as typeof fetch;
  Object.assign(app, { source: 'live', live: null, warn: null, loading: false, loadMsg: null, followNow: true });
});
afterEach(() => {
  stop?.(); stop = null;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const fire = (t: string) => listeners.get(t)?.forEach(f => f());
const marineCalls = () => fetchMock.mock.calls.filter(c => String(c[0]).includes('marine-api')).length;

test('boot restores, loads when online and deletes only the old app caches', async () => {
  saved[LIVE_KEY] = JSON.stringify(calm(NOW - 3600000));
  stop = boot();
  expect(app.live?.at).toBe(NOW - 3600000);
  expect(app.when).toBe(NOW);
  expect(marineCalls()).toBe(1);
  await vi.waitFor(() => expect(cacheDelete).toHaveBeenCalledTimes(2));
  expect(cacheDelete.mock.calls.map(c => c[0]).sort()).toEqual(['pico-fc-v12', 'pico-fc-v13']);
  expect(boot()).toBe(stop);
});

test('offline at start, boot does not load', () => {
  vi.stubGlobal('navigator', { onLine: false });
  stop = boot();
  expect(fetchMock).not.toHaveBeenCalled();
});

test('coming back to the front reloads a forecast over 3 h old, not a recent one', async () => {
  stop = boot();
  await vi.waitFor(() => expect(app.loading).toBe(false));
  fetchMock.mockClear();
  app.live = calm(NOW - 4 * 3600000);
  fire('visibilitychange');
  expect(marineCalls()).toBe(1);
  await vi.waitFor(() => expect(app.loading).toBe(false));
  fetchMock.mockClear();
  app.live = calm(Date.now() - 3600000);
  fire('visibilitychange');
  expect(fetchMock).not.toHaveBeenCalled();
  doc.hidden = true;
  app.live = calm(NOW - 4 * 3600000);
  fire('visibilitychange');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('the 20 s tick keeps now current while visible', async () => {
  stop = boot();
  await vi.waitFor(() => expect(app.loading).toBe(false));
  const before = app.now;
  vi.advanceTimersByTime(20000);
  expect(app.now).toBeGreaterThanOrEqual(before + 20000);
  expect(app.followNow).toBe(true);
  doc.hidden = true;
  const hiddenAt = app.now;
  vi.advanceTimersByTime(60000);
  expect(app.now).toBe(hiddenAt);
});

test('teardown removes the listener and the tick', async () => {
  stop = boot();
  await vi.waitFor(() => expect(app.loading).toBe(false));
  expect(listeners.get('visibilitychange')?.size).toBe(1);
  expect(vi.getTimerCount()).toBe(1);
  stop(); stop = null;
  expect(listeners.get('visibilitychange')?.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
  const s2 = boot();
  expect(listeners.get('visibilitychange')?.size).toBe(1);
  s2();
});
