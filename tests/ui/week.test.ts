import { describe, expect, it } from 'vitest';
import type { WeekDay } from '../../src/engine/forecast';
import { whenAt } from '../../src/engine/time';
import { pickSlot, slotWindow } from '../../src/ui/week';

const day = (date: string, row: (number | null)[]): WeekDay => {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d, date, k: 0, conf: 0, row: [row] };
};

describe('pickSlot', () => {
  it('takes the best part of the day, the earliest on a tie, with its length', () => {
    const p = pickSlot(day('2026-11-24', [1, 0, 0]), 0);
    expect(p).toMatchObject({ len: 6, name: 'afternoon', level: 0 });
    expect(whenAt(p.start).local).toBe('2026-11-24T12:00');
    expect(pickSlot(day('2026-11-24', [null, 2, 1]), 0)).toMatchObject({ len: 4, name: 'evening' });
  });
  /* The Azores clock goes back at 01:00 UTC on 25 Oct 2026, so the day is 25 h long and local midnight plus 6 h is 05:00. */
  it('starts each part at the right local hour on the day the clock goes back', () => {
    for (const [row, hh] of [[[0, 1, 1], '06:00'], [[1, 0, 1], '12:00'], [[2, 2, 0], '18:00']] as const) {
      expect(whenAt(pickSlot(day('2026-10-25', [...row]), 0).start).local).toBe('2026-10-25T' + hh);
    }
  });
  it('and on the day the clock goes forward', () => {
    expect(whenAt(pickSlot(day('2026-03-29', [0, 1, 1]), 0).start).local).toBe('2026-03-29T06:00');
  });
});

describe('slotWindow', () => {
  it('opens the part it is given, even when another part of that day is better', () => {
    /* Morning is the best part (pickSlot would open it); the evening is named, so the evening opens. */
    const d = day('2026-11-24', [0, 1, 1]);
    expect(whenAt(pickSlot(d, 0).start).local).toBe('2026-11-24T06:00');
    const w = slotWindow(d, 2);
    expect(w.len).toBe(4);
    expect(whenAt(w.start).local).toBe('2026-11-24T18:00');
    expect(slotWindow(d, 1)).toMatchObject({ len: 6 });
    expect(whenAt(slotWindow(d, 1).start).local).toBe('2026-11-24T12:00');
  });
  it('starts at the right local hour on the day the clock goes back', () => {
    expect(whenAt(slotWindow(day('2026-10-25', [0, 0, 0]), 2).start).local).toBe('2026-10-25T18:00');
  });
});
