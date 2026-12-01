import type { LatLon, Sector, Spot } from './types';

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

/* The direction a fraction f of the way from a to b, going the short way round; result in [0, 360). */
export function lerpDir(a: number, b: number, f: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return (((a + d * f) % 360) + 360) % 360;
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

/* Degrees from direction d to sector s = [from, to] (clockwise); 0 when inside. */
export function sectorDist(d: number, s: Sector): number {
  const w = (s[1] - s[0] + 360) % 360, off = (d - s[0] + 360) % 360;
  return off <= w ? 0 : Math.min(off - w, 360 - off);
}
/* Share of open-sea wave height that reaches the spot from direction d. Swell longer than 8 s bends round headlands:
   the fade-out widens (45 to 75 degrees) and the floor behind the island rises (0.15 to 0.25) with period. Wind sea
   and swell of 8 s or less are unchanged. */
export function exposure(spot: Spot, d: number | null | undefined, windWave: boolean, per?: number | null): number {
  if (d == null || isNaN(d)) return 0.6;
  let dOpen = 180;
  spot.open.forEach((s) => { dOpen = Math.min(dOpen, sectorDist(d, s)); });
  if (dOpen === 0) return 1;
  const inCh = spot.channel.some((s) => sectorDist(d, s) <= 5);
  const T = windWave || per == null || isNaN(per) ? 8 : per;
  const fade = Math.min(75, Math.max(45, 45 + 5 * (T - 8)));
  const floor = Math.min(0.25, Math.max(0.15, 0.15 + (T - 8) * 0.1 / 6));
  return Math.max(1 - dOpen / fade, inCh ? (windWave ? 0.5 : 0.3) : 0, floor);
}
export function windRel(spot: Spot, from: number | null | undefined): string {
  if (from == null) return '';
  const a = angDiff(from, spot.face);
  return a <= 60 ? 'onshore' : (a >= 120 ? 'offshore' : 'cross-shore');
}
