/* The app's single source of state. Screens read `app` and its derived getters, and change it through the functions below
   or by assigning its fields. The engine stays pure: everything it needs comes from `condCtx()`. */
import type { Cond, CondCtx, Live, ManualValues, Warning } from '../engine/conditions';
import { spotCond } from '../engine/conditions';
import { SPECIES, SPOTS } from '../engine/data';
import { rankSpots, weekData, type RankedSpot, type WeekDay } from '../engine/forecast';
import {
  fetchLive, fetchWarnings, loadFailMessage, loadPrefs, restoreLive, restoreWarn, saveLive, savePrefs, saveWarn, statusText,
  type Len, type Prefs,
} from '../engine/live';
import { km } from '../engine/geo';
import { hmLocal, whenAt } from '../engine/time';
import type { TideState, When } from '../engine/types';

export type Source = 'live' | 'manual';
export type Theme = Prefs['theme'];

/* The legacy what-if form's starting values (index.html init). */
export const DEFAULT_MANUAL: ManualValues = { sst: 19, waveH: 1.8, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 };

const MIN = 60000;
const toMinute = (ms: number): number => Math.floor(ms / MIN) * MIN;

class AppState {
  /** The chosen moment, UTC ms (whole minutes when following now; half-hour aligned when set by the scrubber). */
  when = $state(toMinute(Date.now()));
  followNow = $state(true);
  len = $state<Len>(3);
  fish = $state('');
  spot = $state('madalena');
  source = $state<Source>('live');
  manual = $state<ManualValues>({ ...DEFAULT_MANUAL });
  /** A tide state typed in the what-if form; null uses the computed tide. */
  tideOverride = $state<TideState | null>(null);
  /* The forecast and warnings are large and replaced whole, so they are kept unproxied. */
  live = $state.raw<Live | null>(null);
  warn = $state.raw<Warning[] | null>(null);
  warnAt = $state<number | null>(null);
  loading = $state(false);
  /** The message from the last load (legacy #livemsg); null hides it. */
  loadMsg = $state<string | null>(null);
  /** True when `loadMsg` reports a failed load (the banner shows it as a warning). */
  loadFailed = $state(false);
  gps = $state.raw<{ lat: number; lon: number } | null>(null);
  theme = $state<Theme>('system');
  /** Which fish have their score breakdown open on the spot screen, by species id (legacy state.openFish). */
  openFish = $state<Record<string, boolean>>({});
  /** The month picked on a fish's page (1 to 12); null follows `when`. Only that page uses it, and it resets on leaving. */
  smonth = $state<number | null>(null);
  /** Wall clock, refreshed by the 20 s tick; drives the status age and the week view's first day. */
  now = $state(Date.now());

  ctx: CondCtx = $derived({ source: this.source, live: this.live, manual: this.manual, warnings: this.warn ?? [], gps: this.gps });
  /** `when` as local parts. */
  at: When = $derived(whenAt(this.when));
  /** Every spot at `when`, in SPOTS order. */
  conds: Cond[] = $derived(SPOTS.map((s, i) => spotCond(s, i, this.at, this.ctx)));
  /** Every spot over the window from `when`, best first. */
  ranked: RankedSpot[] = $derived(rankSpots(this.when, this.len, this.fish, this.ctx, this.tideOverride));
  /** Seven days from today; null with typed values, which the week view does not use (its memo ignores them). */
  week: WeekDay[] | null = $derived(this.source === 'manual' ? null : weekData(this.ctx, this.now));
  /** The status pill: same rules as legacy setStatus. */
  status: { text: string; stale: boolean } = $derived(statusText(
    this.source === 'manual' ? 'manual' : this.live ? 'live' : 'none', this.live ? this.live.at : 0, this.now, this.loading));
  /** The pill's short form of `status.text`, so the top bar stays one line. */
  statusShort: string = $derived(shortStatus(this.source, this.live, this.now, this.loading));
}

export function shortStatus(source: Source, live: Live | null, nowMs: number, loading: boolean): string {
  if (source === 'manual') return 'Your values';
  if (!live) return loading ? 'Loading…' : 'No forecast';
  const age = (nowMs - live.at) / 60000;
  return age < 90 ? 'Forecast ' + hmLocal(live.at) : 'Forecast ' + Math.round(age / 60) + ' h old';
}

export const app = new AppState();

/** Where the store reads and writes the outside world. Tests replace these. */
export const io: { fetch: typeof fetch; storage: () => Storage | null } = {
  fetch: (input, init) => fetch(input, init),
  storage: () => { try { return localStorage; } catch { return null; } },
};

export function condCtx(): CondCtx { return app.ctx; }

export function setWhen(utc: number, follow = false): void {
  app.when = utc;
  app.followNow = follow;
}

/** Follow the clock: `when` becomes the current minute. */
export function setNow(nowMs = Date.now()): void {
  app.now = nowMs;
  setWhen(toMinute(nowMs), true);
}

/** Rate the spots with the typed values. */
export function useManual(): void { app.source = 'manual'; }

/** Back to the forecast and the computed tide; loads one if none is saved. */
export function useForecast(): void {
  app.source = 'live';
  app.tideOverride = null;
  if (!app.live) void refresh(true);
}

/** Use the phone's position (legacy b-gps): it draws the dot on the map and, within 30 km, the nearest spot is
    chosen. Sun times always come from the spot, never from the phone. The outcome goes in the message banner, with legacy's wording. */
export function locate(): void {
  const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
  app.loadFailed = false;
  if (!geo) { app.loadFailed = true; app.loadMsg = 'This browser cannot share a location.'; return; }
  app.loadMsg = 'Finding your position…';
  geo.getCurrentPosition(pos => {
    const gps = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    app.gps = gps;
    const best = SPOTS.slice().sort((a, b) => km(gps, a) - km(gps, b))[0];
    const d = km(gps, best);
    if (d > 30) app.loadMsg = 'You are ' + Math.round(d) + ' km from the nearest spot (' + best.name + ').';
    else { app.spot = best.id; app.loadMsg = 'Nearest spot: ' + best.name + ', ' + d.toFixed(1) + ' km away.'; }
  }, err => {
    app.loadFailed = true;
    app.loadMsg = err && err.code === 1
      ? 'Location permission was declined. Allow location for this site in the browser settings, or pick a spot on the map.'
      : 'Could not get a position. Move to open sky and try again.';
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return;
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
}

/** Change the fish, window length or theme, and save them. */
export function setPrefs(p: Partial<Prefs>): void {
  if (p.fish !== undefined) app.fish = p.fish;
  if (p.len !== undefined) app.len = p.len;
  if (p.theme !== undefined) { app.theme = p.theme; applyTheme(p.theme); }
  const s = io.storage();
  if (s) savePrefs(s, { fish: app.fish, len: app.len, theme: app.theme });
}

/** Restore the saved forecast, warnings and preferences (legacy restoreLive, restoreWarn, loadPrefs). */
export function restore(nowMs = Date.now()): void {
  const s = io.storage();
  if (!s) return;
  const live = restoreLive(s, SPOTS.length, nowMs);
  if (live) { app.live = live; app.source = 'live'; }
  const w = restoreWarn(s, nowMs);
  if (w) { app.warn = w.list; app.warnAt = w.at; }
  const p = loadPrefs(s, SPECIES.map(x => x.id));
  app.fish = p.fish; app.len = p.len; app.theme = p.theme;
}

/** Load the forecast (legacy loadLive). An automatic load never replaces typed values; an explicit one (Refresh) does.
    Does nothing while a load is already in flight. */
export async function refresh(explicit: boolean): Promise<void> {
  if (app.loading) return;
  if (explicit) { app.loadMsg = 'Loading the forecast for every spot…'; app.loadFailed = false; }
  app.loading = true;
  /* Warnings come separately; if IPMA can't be reached the last saved list stays. Started inside a promise so that even a
     fetch that throws at once becomes a rejection and cannot leave `loading` stuck. */
  Promise.resolve().then(() => fetchWarnings(io.fetch)).then(list => {
    const at = Date.now();
    app.warn = list; app.warnAt = at;
    const s = io.storage();
    if (s) saveWarn(s, list, at);
  }).catch(() => { /* keep the saved warnings */ });
  try {
    const live = await fetchLive(SPOTS, io.fetch);
    app.live = live;
    const s = io.storage();
    if (s) saveLive(s, live);
    if (explicit || app.source !== 'manual') { app.source = 'live'; app.tideOverride = null; }
    app.loading = false;
    app.loadMsg = explicit ? 'Forecast updated: wind and waves for the next 7 days.' : null;
    app.loadFailed = false;
  } catch {
    app.loading = false;
    /* With a saved forecast, a failed load still puts it back in use, unless typed values are in use and nobody asked. */
    if (app.live && (explicit || app.source !== 'manual')) {
      app.source = 'live';
      if (explicit) app.tideOverride = null;
    }
    app.loadFailed = true;
    app.loadMsg = loadFailMessage(app.source === 'manual' ? 'manual' : app.live ? 'live' : 'none', app.live, Date.now());
  }
}

const FORECAST_OLD_MS = 3 * 3600000;
let teardown: (() => void) | null = null;

/** Start the app: restore saved data, clear the old app's caches, keep "now" current, and load a forecast if online.
    Returns a function that stops the tick and listener. Calling it twice does nothing more. */
export function boot(): () => void {
  if (teardown) return teardown;
  const t0 = Date.now();
  setNow(t0);
  restore(t0);
  applyTheme(app.theme);
  if ('caches' in window) {
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('pico-fc-')).map(k => caches.delete(k)))).catch(() => {});
  }
  const catchUp = (): void => {
    const t = Date.now();
    if (app.followNow) setNow(t); else app.now = t;
  };
  const tick = setInterval(() => { if (!document.hidden) catchUp(); }, 20000);
  const onVisible = (): void => {
    if (document.hidden) return;
    catchUp();
    if (app.live && Date.now() - app.live.at > FORECAST_OLD_MS && !app.loading && navigator.onLine !== false) void refresh(false);
  };
  document.addEventListener('visibilitychange', onVisible);
  if (navigator.onLine !== false) void refresh(false);
  teardown = () => { clearInterval(tick); document.removeEventListener('visibilitychange', onVisible); teardown = null; };
  return teardown;
}
