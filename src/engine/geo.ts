import type { LatLon } from './types';

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

export function km(a: LatLon, b: LatLon): number {
  const R = 6371, r = Math.PI / 180;
  const dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r;
  const h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}
export function angDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function compass16(deg: number): string {
  const n = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return n[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

/* Beaufort force from km/h (upper limits of forces 0 to 11), and a typical km/h for a force. */
export const BFT_MAX = [1, 5, 11, 19, 28, 38, 49, 61, 74, 88, 102, 117];
export function bft(kmh: number): number {
  let f = 0;
  while (f < 12 && kmh >= BFT_MAX[f] + 0.5) f++;
  return f;
}
export function bftKmh(f: number): number {
  const lo = f ? BFT_MAX[f - 1] + 1 : 0, hi = f < 12 ? BFT_MAX[f] : 130;
  return (lo + hi) / 2;
}
export function F(kmh: number): string {
  return 'F' + bft(kmh);
}

/* Map projection, the same one used to draw the coastline paths (tools/map.md). */
export function mapXY(lat: number, lon: number): [number, number] {
  return [(lon + 28.68) * Math.cos(38.5 * Math.PI / 180) * 1000, (38.70 - lat) * 1000];
}
