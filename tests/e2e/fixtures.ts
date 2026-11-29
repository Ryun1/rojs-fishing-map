import type { Page } from '@playwright/test';
import type { Live, Warning } from '../../src/engine/conditions';
import { FIXTURES, liveFixture } from '../engine/fixtures';

export type NetKind = 'calm' | 'mid' | 'rough' | 'offline';

/* Hourly series from the start of 2026-11-23 UTC until 8 days past the real clock, so frozen dates from that day on and
   the real "now" are both covered. */
const START = Date.UTC(2026, 10, 23);
export function fixtureFor(kind: Exclude<NetKind, 'offline'>): Live {
  const hours = Math.ceil((Math.max(Date.now(), START) + 8 * 864e5 - START) / 3600000);
  return liveFixture(START, hours, () => FIXTURES[kind]);
}

/* Serves Open-Meteo marine and weather and the IPMA warnings from the engine fixtures, shaped like the real responses
   (one object per spot, each with an `hourly` block). 'offline' fails every request. */
export async function mockNetwork(page: Page, kind: NetKind, warnings: Warning[] = []): Promise<void> {
  const fx = kind === 'offline' ? null : fixtureFor(kind);
  const serve = (body: unknown) => (route: import('@playwright/test').Route) =>
    fx ? route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } }) : route.abort('internetdisconnected');
  await page.route('https://marine-api.open-meteo.com/**', serve(fx ? fx.m.map(h => ({ hourly: h })) : null));
  await page.route('https://api.open-meteo.com/**', serve(fx ? fx.w.map(h => ({ hourly: h })) : null));
  await page.route('https://api.ipma.pt/**', serve(warnings));
}

/* Fixes the page's clock (fake timers: the 20 s tick only runs when the test advances time). */
export async function freeze(page: Page, iso: string): Promise<void> {
  await page.clock.install({ time: new Date(iso) });
}

/* Puts a saved forecast in localStorage before the app starts, as a phone that loaded one earlier would have. */
export async function savedForecast(page: Page, kind: Exclude<NetKind, 'offline'>, at: number): Promise<void> {
  const live = { ...fixtureFor(kind), at };
  await page.addInitScript(v => { if (!localStorage.getItem('pico-live-v1')) localStorage.setItem('pico-live-v1', v); }, JSON.stringify(live));
}
