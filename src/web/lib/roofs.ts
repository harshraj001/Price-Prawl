import { priceOn, today } from '../../shared/days';
import type { Festival, Stretch } from '../../shared/types';
import type { CityData } from '../scene/city/City';
import type { Roof } from '../scene/city/build';

export interface Plan {
  city: CityData;
  from: number;
  to: number;
  days: number;
  low: { price: number; day: number; at: number } | null;
  high: number | null;
  priceAt: (x: number) => { day: number; price: number | null };
  placeOf: (day: number) => number;
  festivals: { name: string; at: number }[];
  months: { label: string; at: number }[];
}
const FOOT = 2.7,
  RISE = 3.5,
  TODAY = 0.1;

/**
 * Turns a price history into a row of buildings. Time runs left to right and height is price.
 * A price that changed yesterday would be a sliver at the very end, though it's the one that matters most.
 * `roomForToday` lets the newest building run on past today until it's wide enough to see and stand on.
 */
export function plan(
  history: Stretch[],
  span: number,
  now: number,
  festivals: Festival[] = [],
  options: { seed?: number; kites?: number; roomForToday?: boolean } = {},
): Plan {
  const start = history[0]?.[0] ?? now,
    from = Math.min(now - 13, Math.max(start, now - span + 1)),
    days = now - from + 1;
  const pieces: { a: number; b: number; price: number | null }[] = [];
  const add = (a: number, b: number, price: number | null) => {
    if (b < a) return;
    const last = pieces.at(-1);
    if (last && last.price === price) last.b = b;
    else pieces.push({ a, b, price });
  };
  let day = from;
  for (const [a, b, price] of history) {
    if (b < from || a > now) continue;
    // A short silence keeps the last price. A long one is shown honestly, as a building nobody has finished
    if (a > day) {
      const last = pieces.at(-1)?.price ?? null;
      add(day, a - 1, last !== null && a - day <= 9 ? last : null);
    }
    add(Math.max(a, day), Math.min(b, now), price);
    day = Math.min(b, now) + 1;
  }
  if (day <= now) {
    const last = pieces.at(-1)?.price ?? null;
    add(day, now, last !== null && now - day < 4 ? last : null);
  }

  const newest = pieces.at(-1),
    run = newest ? now - newest.a + 1 : 0,
    room = options.roomForToday && newest?.price ? Math.max(0, (TODAY * days - run) / (1 - TODAY)) : 0,
    x = (day: number) => (day > now ? 1 : (day - from) / (days + room));

  const known = pieces.filter((piece): piece is { a: number; b: number; price: number } => piece.price !== null),
    prices = known.map((piece) => piece.price),
    lowest = prices.length ? Math.min(...prices) : null,
    highest = prices.length ? Math.max(...prices) : null;
  // Barely moving prices get barely different roofs
  const range = lowest !== null && highest !== null ? highest - lowest : 0,
    reach = highest ? Math.min(1, range / highest / 0.06) : 0;
  const height = (price: number) => FOOT + (range ? (price - lowest!) / range : 0.5) * RISE * (0.35 + 0.65 * reach);
  const lowPiece = known
    .filter((piece) => piece.price === lowest)
    .sort((p, q) => q.b - q.a - (p.b - p.a) || q.b - p.b)[0];
  // Prices that wobble by a few rupees would make a staircase of slivers, so near-equal neighbours share a building
  const blocks: { a: number; b: number; price: number | null; lowest: boolean }[] = [];
  for (const piece of pieces) {
    const last = blocks.at(-1),
      lowest = piece === lowPiece;
    if (
      last &&
      !lowest &&
      !last.lowest &&
      last.price !== null &&
      piece.price !== null &&
      Math.abs(height(last.price) - height(piece.price)) < 0.2
    ) {
      const w = last.b - last.a + 1,
        v = piece.b - piece.a + 1;
      last.price = (last.price * w + piece.price * v) / (w + v);
      last.b = piece.b;
    } else blocks.push({ ...piece, lowest });
  }
  let nearby = FOOT + 1;
  const roofs = blocks.flatMap((piece): Roof[] => {
    const y = piece.price === null ? nearby : (nearby = height(piece.price)),
      a = x(piece.a),
      b = x(piece.b + 1);
    if (piece.price === null) return [{ a, b, y, gap: true }];
    // A price that held for months is a row of equal houses, not one endless block
    const houses = b - a > 0.34 ? Math.round((b - a) / 0.18) : 1,
      wall = (i: number) =>
        i === 0 || i === houses ? i : i + (((options.seed ?? 7) * 7 + i * 13 + piece.a) % 10) / 20 - 0.225;
    return Array.from({ length: houses }, (_, i) => ({
      a: a + ((b - a) * wall(i)) / houses,
      b: a + ((b - a) * wall(i + 1)) / houses,
      y,
      ...(piece.lowest && range > 0 && i === houses >> 1 && { low: true }),
    }));
  });

  const inside = festivals
    .filter((festival) => festival.to >= from && festival.from <= now)
    .map((festival) => ({ name: festival.name, a: Math.max(0, x(festival.from)), b: Math.min(1, x(festival.to + 1)) }));
  const months: Plan['months'] = [];
  for (let at = from; at <= now; at++) {
    const date = new Date(at * 86_400_000);
    if (date.getUTCDate() === 1)
      months.push({
        label:
          date.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }) +
          (date.getUTCMonth() === 0 ? ` ${date.getUTCFullYear()}` : ''),
        at: x(at),
      });
  }
  return {
    city: {
      roofs,
      festivals: inside.map(({ a, b }) => ({ a, b })),
      seed: options.seed ?? 7,
      ...(options.kites !== undefined && { kites: options.kites }),
    },
    from,
    to: now,
    days,
    low: lowPiece ? { price: lowPiece.price, day: lowPiece.b, at: (x(lowPiece.a) + x(lowPiece.b + 1)) / 2 } : null,
    high: highest,
    months,
    festivals: inside.map(({ name, a, b }) => ({ name, at: (a + b) / 2 })),
    priceAt: (at) => {
      const on = Math.max(from, Math.min(now, from + Math.floor(at * (days + room))));
      return { day: on, price: priceOn(history, on) };
    },
    placeOf: (day) => (x(day) + x(day + 1)) / 2,
  };
}
/** Gives each product its own street, and the same one every time. */
export const seedOf = (key: string): number => {
  let seed = 7;
  for (const letter of key) seed = (seed * 31 + letter.charCodeAt(0)) % 9973;
  return seed + 1;
};
/** A made-up but likely price history, for the street on the home page. */
export const SAMPLE: Stretch[] = (() => {
  const prices = [
      15999, 14999, 15999, 13999, 13499, 15999, 16999, 15499, 14499, 15999, 12999, 15999, 15299, 14999, 13999, 15999,
    ],
    widths = [30, 9, 22, 12, 8, 34, 26, 14, 11, 26, 9, 21, 27, 11, 13, 20];
  let at = 0;
  return prices.map((price, i): Stretch => {
    const from = at;
    at += widths[i]!;
    return [from, at - 1, price];
  });
})();
let sample: CityData | null = null;
/** The street for pages that aren't about one product. */
export const sampleStreet = (): CityData => {
  if (!sample) {
    const now = today(),
      shift = now - SAMPLE.at(-1)![1];
    sample = plan(
      SAMPLE.map(([from, to, price]) => [from + shift, to + shift, price]),
      330,
      now,
      [{ name: '', from: now - 84, to: now - 66 }],
      { seed: 7, kites: 3 },
    ).city;
  }
  return sample;
};
