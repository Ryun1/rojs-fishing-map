import { expect } from 'vitest';

/* Compare engine output to a golden capture. Numbers may differ by 1e-9 (Node vs Chrome Math.sin/cos);
   everything else (strings, booleans, nulls, keys, array lengths) must match exactly. */
export function expectGoldenEqual(actual: unknown, expected: unknown, path = '$'): void {
  if (typeof expected === 'number' && typeof actual === 'number') {
    expect(Math.abs(actual - expected), path + ': ' + actual + ' vs ' + expected).toBeLessThanOrEqual(1e-9);
  } else if (Array.isArray(expected)) {
    expect(Array.isArray(actual), path + ' is an array').toBe(true);
    const a = actual as unknown[];
    expect(a.length, path + ' length').toBe(expected.length);
    expected.forEach((e, i) => expectGoldenEqual(a[i], e, path + '[' + i + ']'));
  } else if (expected && typeof expected === 'object') {
    expect(actual && typeof actual === 'object' && !Array.isArray(actual), path + ' is an object').toBe(true);
    const a = actual as Record<string, unknown>, e = expected as Record<string, unknown>;
    expect(Object.keys(a).sort(), path + ' keys').toEqual(Object.keys(e).sort());
    for (const k of Object.keys(e)) expectGoldenEqual(a[k], e[k], path + '.' + k);
  } else {
    expect(actual, path).toBe(expected);
  }
}
