/* Which part of a week box a tap picks (legacy pickWeek). */
import { SLOTS, type WeekDay } from '../engine/forecast';
import type { Len } from '../engine/live';
import { pad, whenLocal } from '../engine/time';

/** The part of the day with the best level (the earliest on a tie): its start as UTC ms, its length, its name and level.
    The start is read as local date and time, so it is right on the days the clock changes. */
export function pickSlot(day: WeekDay, si: number): { start: number; len: Len; name: string; level: number | null } {
  const lv = day.row[si];
  let best = 0;
  lv.forEach((x, n) => { if (x !== null && (lv[best] === null || x < (lv[best] as number))) best = n; });
  const sl = SLOTS[best];
  return { start: whenLocal(day.date, pad(sl[0]) + ':00').utc, len: (sl[1] - sl[0]) as Len, name: sl[2], level: lv[best] };
}

/** The window for one named part of a day (`slot` indexes SLOTS): its start as UTC ms, read as local date and time,
    and its length. The better line opens exactly the part it names, not the spot's best part (pickSlot). */
export function slotWindow(day: WeekDay, slot: number): { start: number; len: Len } {
  const sl = SLOTS[slot];
  return { start: whenLocal(day.date, pad(sl[0]) + ':00').utc, len: (sl[1] - sl[0]) as Len };
}
