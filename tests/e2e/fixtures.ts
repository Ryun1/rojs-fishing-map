import type { BrowserContext, Page, Route } from '@playwright/test';
import type { Live, Warning } from '../../src/engine/conditions';
import { FIXTURES, liveFixture } from '../engine/fixtures';

export type NetKind = 'calm' | 'mid' | 'rough' | 'long' | 'offline';

/* Hourly series from the start of 2026-11-23 UTC until 8 days past the real clock, so frozen dates from that day on and
   the real "now" are both covered. */
const START = Date.UTC(2026, 10, 23);
export function fixtureFor(kind: Exclude<NetKind, 'offline'>, until?: number): Live {
  const hours = Math.ceil(((until ?? Math.max(Date.now(), START) + 8 * 864e5) - START) / 3600000);
  return liveFixture(START, hours, () => FIXTURES[kind]);
}

/* Serves Open-Meteo marine and weather and the IPMA warnings from the engine fixtures, shaped like the real responses
   (one object per spot, each with an `hourly` block). 'offline' fails every request. With `gate`, Open-Meteo answers
   only once it resolves, so a test can act while a load is in flight. With `until` (UTC ms) the forecast ends then.
   `hits` counts the Open-Meteo marine requests. Pass the context rather than the page when a service worker is
   running, since only context routes see the worker's requests. */
export async function mockNetwork(page: Page | BrowserContext, kind: NetKind, warnings: Warning[] = [], opts: { gate?: Promise<unknown>; until?: number } = {}): Promise<{ hits: () => number }> {
  const fx = kind === 'offline' ? null : fixtureFor(kind, opts.until);
  let marine = 0;
  const serve = (body: unknown, gated = true) => async (route: Route) => {
    if (route.request().url().includes('marine-api')) marine++;
    if (gated && opts.gate) await opts.gate;
    return fx ? route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } }) : route.abort('internetdisconnected');
  };
  await page.route('https://marine-api.open-meteo.com/**', serve(fx ? fx.m.map(h => ({ hourly: h })) : null));
  await page.route('https://api.open-meteo.com/**', serve(fx ? fx.w.map(h => ({ hourly: h })) : null));
  await page.route('https://api.ipma.pt/**', serve(warnings, false));
  return { hits: () => marine };
}

/* Starts the page's clock at `iso`. Time then runs on as normal (and the 20 s tick with it); use page.clock.pauseAt
   to hold it still. */
export async function freeze(page: Page, iso: string): Promise<void> {
  await page.clock.install({ time: new Date(iso) });
}

/* Puts a saved forecast in localStorage before the app starts, as a phone that loaded one earlier would have. */
export async function savedForecast(page: Page, kind: Exclude<NetKind, 'offline'>, at: number): Promise<void> {
  const live = { ...fixtureFor(kind), at };
  await page.addInitScript(v => { if (!localStorage.getItem('pico-live-v1')) localStorage.setItem('pico-live-v1', v); }, JSON.stringify(live));
}
