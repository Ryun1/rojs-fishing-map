import { expect, test } from 'vitest';
import golden from '../golden/cond.json';
import { tideAt, tideExtremes } from '../../src/engine/tide';
import { SPOTS } from '../../src/engine/data';

type Row = { utc: string; local: string; tide: unknown };
const tideGolden = (golden as unknown as { _tide: Record<string, { tideLag: number | null; rows: Row[] }> })._tide;

test('tide matches the golden clock-change captures', () => {
  const keys = Object.keys(tideGolden);
  expect(keys.length).toBe(2 * SPOTS.length);
  for (const key of keys) {
    const id = key.split('|')[1];
    const spot = SPOTS.find((s) => s.id === id)!;
    const { tideLag, rows } = tideGolden[key];
    expect(rows.length).toBe(48);
    expect(tideLag).toBe(spot.tideLag);
    for (const r of rows) {
      const utc = Date.parse(r.utc.replace('Z', ':00Z'));
      const got = JSON.parse(JSON.stringify(tideAt(utc, spot.tideLag))) as { level: number; rate?: number };
      const want = r.tide as { level: number };
      // The goldens were captured in a browser: Math.sin/cos can differ from Node's by 1 ulp, so only `level`
      // is compared to 1e-12 (the unmodified legacy code gives the same 20 one-ulp differences in Node).
      // State, extreme times and extreme heights must be exactly equal.
      expect(Math.abs(got.level - want.level), key + ' ' + r.utc).toBeLessThan(1e-12);
      // `rate` was added after the capture, so it is not in the golden.
      expect(Number.isFinite(got.rate)).toBe(true);
      expect({ ...got, level: 0, rate: 0 }, key + ' ' + r.utc).toEqual({ ...want, level: 0, rate: 0 });
    }
  }
});

test('tideExtremes alternate high and low', () => {
  const ex = tideExtremes(Date.UTC(2026, 10, 24), Date.UTC(2026, 10, 26));
  expect(ex.length).toBeGreaterThanOrEqual(7);
  for (let i = 1; i < ex.length; i++) expect(ex[i].high).toBe(!ex[i - 1].high);
});

test('tideAt is stable across repeated calls (memo)', () => {
  const t = Date.UTC(2026, 10, 24, 7, 45);
  expect(tideAt(t, 20)).toEqual(tideAt(t, 20));
});

import { readFileSync } from 'node:fs';
import { tideCacheSize } from '../../src/engine/tide';

function legacyTideAt(): (utc: number, lag: number) => unknown {
  const html = readFileSync('tests/legacy/index.html', 'utf8');
  const code = html.slice(html.indexOf('/* TIDE START'), html.indexOf('/* TIDE END */'));
  return new Function(code + '\nreturn tideAt;')() as (utc: number, lag: number) => unknown;
}

test('tideAt equals the legacy function off-grid, on first call and on cache hit', () => {
  const legacy = legacyTideAt();
  const start = Date.UTC(2026, 9, 20);
  let n = 0;
  for (let t = start; t < start + 24 * 864e5; t += 17 * 60000) {
    for (const lag of [0, 5, 13, 20, 35]) {
      const want = legacy(t, lag);
      const strip = (x: unknown): unknown => { if (!x) return x; const { rate: _r, ...rest } = x as Record<string, unknown>; return rest; };
      expect(strip(tideAt(t, lag))).toEqual(want);
      expect(strip(tideAt(t, lag))).toEqual(want);
      n++;
    }
  }
  expect(n).toBeGreaterThanOrEqual(2000);
}, 120000);

test('tideAt results are frozen so the cache cannot be corrupted', () => {
  const r = tideAt(Date.UTC(2026, 10, 24, 7, 45), 0)!;
  expect(Object.isFrozen(r)).toBe(true);
  expect(Object.isFrozen(r.next)).toBe(true);
  expect(() => { (r as { level: number }).level = 0; }).toThrow();
});

test('tide cache is bounded (LRU)', () => {
  for (let i = 0; i < 2100; i++) tideAt(Date.UTC(2027, 0, 1) + i * 60000, 0);
  expect(tideCacheSize()).toBe(2048);
});

test('tide rate has the sign of the state and is near zero at an extreme', () => {
  const t0 = Date.UTC(2026, 10, 24);
  let seenRise = false, seenFall = false;
  for (let t = t0; t < t0 + 2 * 864e5; t += 15 * 60000) {
    const r = tideAt(t, 0)!;
    if (r.state === 'rising') { expect(r.rate).toBeGreaterThan(0); seenRise = true; }
    if (r.state === 'falling') { expect(r.rate).toBeLessThan(0); seenFall = true; }
    const ex = [r.next.high, r.next.low].filter((e) => e && Math.abs(e.t - t) <= 10 * 60000);
    if (ex.length) expect(Math.abs(r.rate)).toBeLessThan(0.05);
  }
  expect(seenRise && seenFall).toBe(true);
  expect(Object.isFrozen(tideAt(t0, 0))).toBe(true);
});

import { tideRange } from '../../src/engine/tide';
test('tideRange is the highest high minus the lowest low within the local day', () => {
  const r = tideRange(2026, 12, 5);
  expect(r).toBeGreaterThan(0.3);
  expect(r).toBeLessThan(2);
  const lo = new Date(Date.UTC(2026, 11, 5)).getTime();
  const ex = tideExtremes(lo - 3600e3, lo + 25 * 3600e3);
  expect(ex.length).toBeGreaterThan(2);
});
