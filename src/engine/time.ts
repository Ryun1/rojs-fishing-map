import type { When } from './types';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const pad = (n: number): string => (n < 10 ? '0' : '') + n;
export const hm = (mins: number): string => {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
};

export type AzParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

/* One formatter, reused: building an Intl.DateTimeFormat is slow, and the week view asks for hundreds of times. */
const AZF = new Intl.DateTimeFormat('en-GB', { timeZone: 'Atlantic/Azores', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function azParts(d: Date): AzParts {
  const o: Record<string, number> = {};
  AZF.formatToParts(d).forEach((p) => {
    if (p.type !== 'literal') o[p.type] = +p.value;
  });
  return o as unknown as AzParts;
}

export function azOffsetMin(d: Date): number {
  const p = azParts(d);
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - d.getTime()) / 60000);
}

/** Local midnight (Azores) of a date, as UTC milliseconds. */
export function localMidnight(y: number, month: number, d: number): number {
  const guess = Date.UTC(y, month - 1, d);
  return guess - azOffsetMin(new Date(guess)) * 60000;
}

/** A When from a local date (YYYY-MM-DD) and time (HH:MM): legacy readWhen without the DOM. */
export function whenLocal(date: string, time: string): When {
  const dp = date.split('-').map(Number), tp = time.split(':').map(Number);
  const guess = Date.UTC(dp[0], dp[1] - 1, dp[2], tp[0], tp[1]);
  return { y: dp[0], month: dp[1], d: dp[2], t: tp[0] * 60 + tp[1], utc: guess - azOffsetMin(new Date(guess)) * 60000, local: date + 'T' + time };
}

/** The same shape, for any moment given as UTC milliseconds. */
export function whenAt(utcMs: number): When {
  const p = azParts(new Date(utcMs)), date = p.year + '-' + pad(p.month) + '-' + pad(p.day);
  return { y: p.year, month: p.month, d: p.day, t: p.hour * 60 + p.minute, utc: utcMs, local: date + 'T' + pad(p.hour) + ':' + pad(p.minute) };
}

function hmUTC(ms: number): string {
  const d = new Date(ms);
  return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}
export function hmLocal(ms: number): string {
  return hmUTC(ms + azOffsetMin(new Date(ms)) * 60000);
}

/** Date and time in words, e.g. "Tue 24 Nov, 12:58". */
export function fmtWhen(w: When, withYear?: boolean): string {
  return DAYS[new Date(Date.UTC(w.y, w.month - 1, w.d)).getUTCDay()] + ' ' + w.d + ' ' + MONTHS[w.month - 1].slice(0, 3) + (withYear ? ' ' + w.y : '') + ', ' + hm(w.t);
}
