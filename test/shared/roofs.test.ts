import { describe, expect, it } from 'vitest';
import { priceOn } from '../../src/shared/days';
import type { Stretch } from '../../src/shared/types';
import { acrossOf, inRows, plan, readable, seedOf, shareOut, stops } from '../../src/web/lib/roofs';

const NOW = 20_800;
const history: Stretch[] = [
  [NOW - 99, NOW - 60, 1000],
  [NOW - 59, NOW - 50, 700],
  [NOW - 20, NOW, 900],
];

describe('the street', () => {
  const street = plan(history, 100, NOW, [{ name: 'Big Sale', from: NOW - 58, to: NOW - 52 }]);

  it('runs without holes from the first day to today', () => {
    const { roofs } = street.city;
    expect(roofs[0]!.a).toBe(0);
    expect(roofs.at(-1)!.b).toBeCloseTo(1);
    for (let i = 1; i < roofs.length; i++) expect(roofs[i]!.a).toBeCloseTo(roofs[i - 1]!.b);
  });
  it('puts the lowest price on the lowest roof, with the fish', () => {
    const low = street.city.roofs.find((roof) => roof.low)!;
    expect(low.y).toBe(Math.min(...street.city.roofs.map((roof) => roof.y)));
    expect(street.low).toMatchObject({ price: 700 });
  });
  it('shows a long silence as an unfinished building', () => {
    expect(street.city.roofs.filter((roof) => roof.gap)).toHaveLength(1);
    expect(street.priceAt(0.65).price).toBeNull();
  });
  it('reads a price back from any place on it', () => {
    expect(street.priceAt(0)).toEqual({ day: NOW - 99, price: 1000 });
    expect(street.priceAt(0.9999)).toEqual({ day: NOW, price: 900 });
  });
  it('makes room for a price that has only just changed', () => {
    const fresh: Stretch[] = [
        [NOW - 179, NOW - 2, 1000],
        [NOW - 1, NOW, 800],
      ],
      narrow = plan(fresh, 180, NOW),
      wide = plan(fresh, 180, NOW, [], { across: 31 }),
      last = wide.city.roofs.at(-1)!;
    expect(1 - narrow.city.roofs.at(-1)!.a).toBeLessThan(0.02);
    expect(last).toMatchObject({ b: 1, low: true });
    expect(1 - last.a).toBeCloseTo(0.1);
    expect(wide.priceAt(0.98)).toEqual({ day: NOW, price: 800 });
    expect(wide.priceAt(last.a - 0.001)).toEqual({ day: NOW - 2, price: 1000 });
    for (const day of [NOW - 179, NOW - 60, NOW - 2, NOW]) expect(wide.priceAt(wide.placeOf(day)).day).toBe(day);
  });
  it('joins prices that only wobble', () => {
    const wobble = Array.from({ length: 60 }, (_, i): Stretch => [
      NOW - 59 + i,
      NOW - 59 + i,
      i === 30 ? 600 : 1000 + (i % 2),
    ]);
    const { roofs } = plan(wobble, 60, NOW).city;
    expect(new Set(roofs.map((roof) => roof.y)).size).toBe(3);
    expect(roofs.length).toBeLessThan(9);
  });
  it('draws a price that never moved as a row of houses, side by side', () => {
    const { roofs } = plan([[NOW - 179, NOW, 500]], 180, NOW).city;
    expect(roofs.length).toBeGreaterThan(3);
    roofs.slice(1).forEach((roof, i) => expect(roof.a).toBeCloseTo(roofs[i]!.b));
    for (const roof of roofs) expect(roof.b - roof.a).toBeGreaterThan(0.08);
  });
  it('copes with a product nobody has seen before', () => {
    expect(plan([[NOW, NOW, 500]], 180, NOW)).toMatchObject({ days: 14, low: { price: 500 } });
    expect(plan([], 180, NOW).low).toBeNull();
  });
  it('gives each product its own street, every time', () => {
    expect(seedOf('63-1')).toBe(seedOf('63-1'));
    expect(seedOf('63-1')).not.toBe(seedOf('63-2'));
  });
});

describe('a street with room for every house', () => {
  // Sales of a day or two between longer prices, a silence, and the lowest price on a single day
  const steps: [days: number, price: number | null][] = [
      [40, 1000],
      [2, 760],
      [25, 990],
      [1, 600],
      [30, 1100],
      [1, 1090],
      [3, 900],
      [20, null],
      [2, 1200],
      [14, 850],
      [1, 1010],
      [30, 1180],
      [1, 700],
      [9, 940],
      [1, 880],
    ],
    total = steps.reduce((sum, [days]) => sum + days, 0),
    busy: Stretch[] = [];
  let day = NOW - total + 1;
  for (const [days, price] of steps) {
    if (price !== null) busy.push([day, day + days - 1, price]);
    day += days;
  }

  for (const width of [320, 390, 768, 1366, 1920])
    for (const span of [90, 180, 4000]) {
      const across = acrossOf(width),
        street = plan(busy, span, NOW, [], { across }),
        { roofs } = street.city;
      it(`gives every house enough room, on ${width} px and ${span} days`, () => {
        const least = Math.min(...roofs.map((roof) => (roof.b - roof.a) * across));
        expect(least).toBeGreaterThan(width < 700 ? 1.09 : 1.4);
        expect((1 - roofs.at(-1)!.a) * across).toBeGreaterThan(2.29); // the cat stands there
        expect(roofs[0]!.a).toBe(0);
        expect(roofs.at(-1)!.b).toBe(1);
        roofs.slice(1).forEach((roof, i) => expect(roof.a).toBeCloseTo(roofs[i]!.b));
      });
      it(`stays true, on ${width} px and ${span} days`, () => {
        let last = -1;
        for (let on = street.from; on <= NOW; on++) {
          const at = street.placeOf(on);
          expect(at).toBeGreaterThan(last);
          last = at;
          expect(street.priceAt(at)).toEqual({ day: on, price: priceOn(busy, on) });
        }
      });
      it(`never mixes the lowest price or today's with others, on ${width} px and ${span} days`, () => {
        const low = roofs.find((roof) => roof.low)!,
          at = street.placeOf(street.low!.day);
        expect(low.y).toBe(Math.min(...roofs.map((roof) => roof.y)));
        expect(roofs.filter((roof) => roof.y === low.y)).toHaveLength(1);
        expect(at > low.a && at < low.b).toBe(true);
        expect(street.low!.at).toBeCloseTo((low.a + low.b) / 2);
        expect(street.priceAt(roofs.at(-1)!.a + 1e-6).day).toBe(NOW);
      });
      it(`keeps the cat on the house of its day, on ${width} px and ${span} days`, () => {
        const { place, dayAt } = stops(across),
          houseAt = (x: number) => roofs.find((roof) => x >= roof.a && x < roof.b)!.y;
        for (let on = street.from; on <= NOW; on++) {
          const x = street.placeOf(on);
          expect(dayAt(place(x))).toBeCloseTo(x);
          expect(houseAt(place(x))).toBe(houseAt(x));
        }
      });
    }

  it('joins neighbours that differ least when there is no room for all', () => {
    const count = (across: number) => new Set(plan(busy, 4000, NOW, [], { across }).city.roofs.map(({ y }) => y)).size;
    expect(count(13)).toBeLessThan(count(31));
    expect(count(13)).toBeGreaterThan(4);
  });
  it('has no slivers when prices and silences take turns', () => {
    const now = NOW,
      patchy = Array.from({ length: 12 }, (_, i): Stretch => [
        now - 400 + i * 34,
        now - 400 + i * 34 + 4,
        900 + i * 20,
      ]),
      history: Stretch[] = [...patchy, [now - 8, now, 800]];
    for (const width of [320, 390, 1366]) {
      const across = acrossOf(width),
        street = plan(history, 4000, now, [], { across }),
        { roofs } = street.city;
      expect(Math.min(...roofs.map((roof) => (roof.b - roof.a) * across))).toBeGreaterThan(1.09);
      expect(roofs.some((roof) => roof.gap)).toBe(true);
      for (let on = street.from; on <= now; on++)
        expect(street.priceAt(street.placeOf(on))).toEqual({ day: on, price: priceOn(history, on) });
    }
  });
  it('takes room from the wide ones only', () => {
    const wide = shareOut([100, 1, 50, 1], [0.1, 0.1, 0.1, 0.1]);
    expect(wide.reduce((sum, one) => sum + one, 0)).toBeCloseTo(1);
    expect(wide[1]).toBe(0.1);
    expect(wide[0]! / wide[2]!).toBeCloseTo(2);
    expect(shareOut([5, 5], [0.9, 0.9])).toEqual([0.5, 0.5]);
  });
  it('leaves out months and festivals without room for their names', () => {
    const months = ['Jan 2026', 'Feb', 'Mar', 'Apr'].map((label, i) => ({ label, at: [0, 0.1, 0.4, 0.99][i]! }));
    expect(readable(months, 390).map(({ label }) => label)).toEqual(['Jan 2026', 'Mar']);
    const fairs = ['Great Indian Festival', 'Prime Day', 'Big Sale'].map((name, i) => ({ name, at: 0.4 - i * 0.1 }));
    expect(inRows(fairs, 390).map(({ name, row }) => [name, row])).toEqual([
      ['Big Sale', 0],
      ['Prime Day', 1],
    ]);
    expect(inRows(fairs, 1920).map(({ row }) => row)).toEqual([0, 0, 0]);
  });
});
