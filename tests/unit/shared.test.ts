import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, localDay } from '../../src/shared/dates.ts';
import { shade, streak } from '../../src/shared/scoring.ts';

describe('dates', () => {
  it('formats the local day', () => expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'));
  it('crosses a year end', () => expect(addDays('2026-12-31', 1)).toBe('2027-01-01'));
  it('counts days across a clock change', () => {
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(daysBetween('2026-10-26', '2026-10-24')).toBe(-2);
  });
});

describe('activity grid', () => {
  it('starts each shade at 1, 3, 6 and 10 points', () => {
    expect([0, 1, 2, 3, 5, 6, 9, 10, 99].map(shade)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it('keeps the streak while today is still empty', () => {
    expect(streak(new Set(['2026-12-27', '2026-12-28']), '2026-12-29')).toBe(2);
    expect(streak(new Set(['2026-12-27', '2026-12-28', '2026-12-29']), '2026-12-29')).toBe(3);
  });
  it('stops at a gap', () => {
    expect(streak(new Set(['2026-12-25', '2026-12-26', '2026-12-28']), '2026-12-29')).toBe(1);
    expect(streak(new Set(['2026-12-20']), '2026-12-29')).toBe(0);
  });
});
