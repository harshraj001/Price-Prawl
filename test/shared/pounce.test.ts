import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyRound, Stretch } from '../../src/shared/types';
import {
  addDay,
  countDay,
  daysInARow,
  keepGoing,
  scoreOf,
  scoresSoFar,
  streetOf,
  untilTomorrow,
} from '../../src/web/lib/pounce';
import { mistFrom, RUN } from '../../src/web/scene/city/view';

const NOW = 20_812,
  round = (history: Stretch[], low: number, high: number): DailyRound => ({
    name: 'Phone',
    image: '',
    shopName: 'Shop',
    history,
    low,
    high,
  }),
  /** Forty days in the middle that nobody wrote down. */
  gap = round(
    [
      [NOW - 179, NOW - 120, 46_999],
      [NOW - 119, NOW - 100, 42_990],
      [NOW - 59, NOW - 30, 36_499],
      [NOW - 29, NOW, 44_000],
    ],
    36_499,
    46_999,
  ),
  place = (day: number) => RUN.from + ((day - NOW + 179.5) / 180) * (RUN.to - RUN.from);

describe('a round of the game', () => {
  const street = streetOf(gap);

  it('charges the last known price on days without one', () => {
    for (const day of [NOW - 99, NOW - 80, NOW - 60]) {
      const { price } = street.at(place(day));
      expect(price).toBe(42_990);
      expect(scoreOf(gap, price)).toBe(38);
    }
  });
  it('moves the date on through such days', () => {
    const days = Array.from({ length: 40 }, (_, i) => street.at(place(NOW - 99 + i)).day);
    expect(new Set(days).size).toBeGreaterThan(35);
  });
  it('runs from the first day to the last', () => {
    expect(street.at(RUN.from)).toEqual({ day: NOW - 179, price: 46_999 });
    expect(street.at(RUN.to)).toEqual({ day: NOW, price: 44_000 });
    expect(street.at(0).day).toBe(NOW - 179);
    expect(street.at(1).day).toBe(NOW);
  });
  it('stands every day on the roof of its price', () => {
    const { roofs } = street.city,
      heights = new Map<number, number>();
    for (let day = NOW - 179; day <= NOW; day += 7) {
      const { price } = street.at(place(day)),
        roof = roofs.find(({ a, b }) => place(day) >= a && place(day) < b)!;
      expect(heights.get(price) ?? roof.y).toBeCloseTo(roof.y);
      heights.set(price, roof.y);
    }
    expect(heights.size).toBe(4);
  });
  it('covers the street, and leaves the cat clear', () => {
    expect(street.city.mist).toBe(true);
    for (const aspect of [1.05, 1.5, 3.4]) {
      const ahead = mistFrom(RUN.from, aspect) / aspect - RUN.from;
      expect(ahead * aspect).toBeGreaterThan(0.135); // half a cat
      expect(ahead).toBeLessThan(0.25);
    }
  });
  it('gives nothing for the highest price and everything for the lowest', () => {
    expect([46_999, 36_499, 50_000].map((paid) => scoreOf(gap, paid))).toEqual([0, 100, 0]);
  });
});

describe('days in a row', () => {
  it('counts on from yesterday and starts again after a break', () => {
    const one = addDay(null, NOW),
      two = addDay(one, NOW + 1);
    expect(one.count).toBe(1);
    expect(two.count).toBe(2);
    expect(addDay(two, NOW + 1)).toBe(two);
    expect(addDay(two, NOW + 3).count).toBe(1);
  });
});

describe('the time until the next game', () => {
  const at = (time: string) => untilTomorrow(Date.parse(`2026-12-25T${time}+05:30`));
  it('counts to midnight in India', () => {
    expect(at('18:48:00')).toBe('5 h 12 min');
    expect(at('22:00:00')).toBe('2 h');
    expect(at('23:48:20')).toBe('12 min');
    expect(at('23:59:59')).toBe('1 min');
    expect(at('00:00:00')).toBe('24 h');
  });
});

describe('what the browser remembers', () => {
  let kept: Map<string, string>;
  beforeEach(() => {
    kept = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    });
    keepGoing(null);
  });
  it('goes on with the same day only', () => {
    keepGoing({ day: NOW, scores: [40, 100] });
    expect(scoresSoFar(NOW, 5)).toEqual([40, 100]);
    expect(scoresSoFar(NOW + 1, 5)).toEqual([]);
    keepGoing(null);
    expect(scoresSoFar(NOW, 5)).toEqual([]);
    expect(kept.size).toBe(0);
  });
  it('ignores what it cannot read', () => {
    for (const odd of ['{', '7', '{"day":20812}', '{"day":20812,"scores":["a"]}']) {
      kept.set('prawl-game-now', odd);
      expect(scoresSoFar(NOW, 5)).toEqual([]);
    }
  });
  it('works when nothing can be saved', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    });
    keepGoing({ day: NOW, scores: [40] });
    expect(scoresSoFar(NOW, 5)).toEqual([40]);
    countDay(NOW);
    expect(daysInARow(NOW)).toBe(1);
    kept.clear();
  });
  it('knows how many days in a row', () => {
    for (const day of [NOW - 1, NOW, NOW]) countDay(day);
    expect(daysInARow(NOW)).toBe(2);
    expect(daysInARow(NOW - 1)).toBe(1);
  });
});
