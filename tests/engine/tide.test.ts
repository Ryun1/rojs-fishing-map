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
      const got = JSON.parse(JSON.stringify(tideAt(utc, spot.tideLag))) as { level: number };
      const want = r.tide as { level: number };
      // The goldens were captured in a browser: Math.sin/cos can differ from Node's by 1 ulp, so only `level`
      // is compared to 1e-12 (the unmodified legacy code gives the same 20 one-ulp differences in Node).
      // State, extreme times and extreme heights must be exactly equal.
      expect(Math.abs(got.level - want.level), key + ' ' + r.utc).toBeLessThan(1e-12);
      expect({ ...got, level: 0 }, key + ' ' + r.utc).toEqual({ ...want, level: 0 });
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
      expect(tideAt(t, lag)).toEqual(want);
      expect(tideAt(t, lag)).toEqual(want);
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
