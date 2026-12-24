import { describe, expect, it } from 'vitest';
import { calendar, extend, parseDay, priceOn, rupees, showDay, tidy, today, withReading } from '../../src/shared/days';

describe('days', () => {
  it('change at midnight in India', () => {
    const midnight = Date.UTC(2026, 11, 24, 18, 30);
    expect(showDay(today(midnight - 1), true)).toBe('24 Dec 2026');
    expect(showDay(today(midnight), true)).toBe('25 Dec 2026');
  });
  it('read and write dates', () => {
    expect(showDay(parseDay('2026-02-28T10:00:00')!, true)).toBe('28 Feb 2026');
    expect(parseDay('soon')).toBeNull();
  });
  it('group rupees the Indian way', () => {
    expect(rupees(1234567.4)).toBe('₹12,34,567');
  });
});

describe('price stretches', () => {
  it('are put in order, joined, and cleaned of nonsense', () => {
    expect(
      tidy([
        [20, 25, 500],
        [10, 19, 400],
        [26, 30, 500],
        [5, 7, 0],
        [40, 35, 300],
      ]),
    ).toEqual([
      [10, 19, 400],
      [20, 30, 500],
      [35, 40, 300],
    ]);
  });
  it('keep the newer price when two overlap', () => {
    expect(
      tidy([
        [10, 20, 500],
        [15, 25, 400],
      ]),
    ).toEqual([
      [10, 14, 500],
      [15, 25, 400],
    ]);
  });
  it('carry a price over a short silence but not a long one', () => {
    const history = tidy([
      [10, 12, 500],
      [30, 31, 600],
    ]);
    expect(priceOn(history, 9)).toBeNull();
    expect(priceOn(history, 15)).toBe(500);
    expect(priceOn(history, 16)).toBeNull();
    expect(priceOn(history, 31)).toBe(600);
  });
  it('are filled in day by day', () => {
    expect(calendar([[8, 9, 100]], 10, 4)).toEqual([null, 100, 100, 100]);
  });
  it('reach the day of our own reading', () => {
    expect(withReading([[1, 10, 100]], 90, 13)).toEqual([
      [1, 10, 100],
      [13, 13, 90],
    ]);
    expect(withReading([[1, 10, 100]], 100, 12)).toEqual([[1, 12, 100]]);
    expect(withReading([[1, 10, 100]], 90, 10)).toEqual([[1, 10, 100]]);
    expect(withReading([], 90, 10)).toEqual([]);
  });
  it('accept our own prices only after the source stops', () => {
    expect(
      extend(
        [[1, 10, 100]],
        [
          [9, 9, 50],
          [11, 11, 90],
        ],
      ),
    ).toEqual([
      [1, 10, 100],
      [11, 11, 90],
    ]);
  });
});
