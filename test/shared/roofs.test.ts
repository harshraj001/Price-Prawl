import { describe, expect, it } from 'vitest';
import type { Stretch } from '../../src/shared/types';
import { plan, seedOf } from '../../src/web/lib/roofs';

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
      wide = plan(fresh, 180, NOW, [], { roomForToday: true }),
      last = wide.city.roofs.at(-1)!;
    expect(1 - narrow.city.roofs.at(-1)!.a).toBeLessThan(0.02);
    expect(last).toMatchObject({ b: 1, low: true });
    expect(1 - last.a).toBeCloseTo(0.1);
    expect(wide.priceAt(0.95)).toEqual({ day: NOW, price: 800 });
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
