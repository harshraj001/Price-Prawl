import { priceOn, today } from '../../shared/days';
import type { Festival, Stretch } from '../../shared/types';
import type { CityData } from '../scene/city/City';
import type { Roof } from '../scene/city/build';
import { VIEW } from '../scene/city/view';

export interface Plan {
  city: CityData;
  from: number;
  to: number;
  days: number;
  /** The lowest price, the days it lasted, and the middle of its house. */
  low: { price: number; first: number; day: number; at: number } | null;
  high: number | null;
  priceAt: (x: number) => { day: number; price: number | null };
  placeOf: (day: number) => number;
  festivals: { name: string; at: number }[];
  months: { label: string; at: number }[];
}
const FOOT = 2.7,
  RISE = 3.5;

/** How many units of street fit on a page this wide. The heights are those of `.city` in parts.css. */
export const acrossOf = (wide: number): number =>
  Math.round((VIEW.high * wide) / Math.max(300, Math.min(440, wide * 0.34)));

/** How wide houses are, in units, on a street of this width. */
function sizes(across: number) {
  const least = Math.max(1.1, Math.min(1.8, 0.875 + across * 0.025));
  return {
    least,
    /** Room for the fish and its label. */
    low: least * 1.4,
    /** The cat stands on the newest one. */
    newest: Math.max(2.3, across * 0.1),
    /** A longer price is a row of houses, about this wide each. */
    house: least * 1.95,
    /** Shorter silences than this are one building site. */
    site: least * 2.6,
  };
}

/** How much of the street may go to the least that houses need. The rest is shared out by days, so that time still shows. */
const FIXED = 0.75;

/**
 * The cat is wider than a day, so it stops a little short of each end. These turn a day's place into the cat's, and back.
 * It never leaves the first or the newest house for that, or it would stand on another price.
 */
export function stops(across: number) {
  const { least, newest } = sizes(across),
    [left, right] = [least / across, newest / across],
    first = left / 2,
    last = 1.2 / across;
  return {
    first,
    last: 1 - last,
    place: (x: number): number =>
      x < left
        ? first + (x / left) * (left - first)
        : x > 1 - right
          ? 1 - last - ((1 - x) / right) * (right - last)
          : x,
    dayAt: (at: number): number =>
      at < left
        ? Math.max(0, ((at - first) / (left - first)) * left)
        : at > 1 - right
          ? Math.min(0.9999, 1 - ((1 - last - at) / (right - last)) * right)
          : at,
  };
}

interface Block {
  a: number;
  b: number;
  price: number | null;
  /** The lowest price, or today's. These are never mixed with a neighbour. */
  lowest: boolean;
  newest: boolean;
}
const daysOf = (block: Block): number => block.b - block.a + 1;
/** Two neighbours become one, with the average price of their days. Next to a silence the longer one decides. */
function join(one: Block, two: Block): Block {
  const v = daysOf(one),
    w = daysOf(two),
    mixed = one.price === null || two.price === null,
    price = mixed ? (v < w ? two : one).price : (one.price! * v + two.price! * w) / (v + w);
  return { ...one, b: two.b, price, newest: two.newest };
}
/**
 * Joins the neighbours that differ least until houses need no more than FIXED of the street. The lowest price and
 * today's stay as they are. Silences do too, unless there's no room at all: then the shorter of a price and a silence
 * goes into the other. The cat still tells the truth about each day.
 */
function squeeze(blocks: Block[], need: (blocks: Block[]) => number): Block[] {
  let left = blocks;
  for (let needed = need(left); needed > FIXED; needed = need(left)) {
    let best = -1,
      least = Infinity;
    for (let i = 1; i < left.length; i++) {
      const one = left[i - 1]!,
        two = left[i]!;
      if (one.lowest || two.lowest || two.newest) continue;
      let apart = Math.abs((one.price ?? 0) - (two.price ?? 0));
      if ((one.price === null) !== (two.price === null))
        apart = needed > 1 ? 1e9 + Math.min(daysOf(one), daysOf(two)) : Infinity; // only when nothing else is left
      if (apart < least) [best, least] = [i, apart];
    }
    if (best < 0) break;
    left = [...left.slice(0, best - 1), join(left[best - 1]!, left[best]!), ...left.slice(best + 1)];
  }
  return left;
}
/** Shares the street out by days, but nobody gets less than they need. The wide ones give in proportion. */
export function shareOut(days: number[], needs: number[]): number[] {
  const all = needs.reduce((sum, need) => sum + need, 0);
  if (all >= 1) return needs.map((need) => need / all);
  const poor = new Set<number>();
  for (;;) {
    let room = 1,
      rest = 0;
    days.forEach((count, i) => (poor.has(i) ? (room -= needs[i]!) : (rest += count)));
    const short = days.findIndex((count, i) => !poor.has(i) && (count * room) / rest < needs[i]! - 1e-9);
    if (short < 0) return days.map((count, i) => (poor.has(i) ? needs[i]! : (count * room) / rest));
    poor.add(short);
  }
}

/**
 * For the game, where every day is equally wide on every screen: only the walls between houses move. The lowest price
 * gets its room from both neighbours, and a house that's still too narrow goes into the one closest in price.
 */
function settle(blocks: Block[], least: number, room: number): Block[] {
  const start = blocks[0]!.a,
    end = blocks.at(-1)!.b + 1,
    low = blocks.find((block) => block.lowest),
    sides: Block[][] = [];
  let from = end,
    to = end;
  if (low) {
    const wide = Math.max(daysOf(low), Math.min(room, end - start));
    from = Math.max(start, Math.min(end - wide, (low.a + low.b + 1 - wide) / 2));
    to = from + wide;
    if (from - start < least) from = start;
    if (end - to < least) to = end;
  }
  for (const [left, right] of [
    [start, from],
    [to, end],
  ] as const) {
    let side = blocks
      .filter((block) => block !== low && block.b + 1 > left && block.a < right)
      .map((block) => ({ ...block, a: Math.max(left, block.a), b: Math.min(right, block.b + 1) - 1 }));
    // The lowest price may have grown over a whole neighbour
    if (side.length) [side[0]!.a, side.at(-1)!.b] = [left, right - 1];
    while (side.length > 1) {
      const wides = side.map(daysOf),
        i = wides.indexOf(Math.min(...wides)),
        apart = (other: Block | undefined) =>
          !other
            ? Infinity
            : other.price === null || side[i]!.price === null
              ? 1e9
              : Math.abs(other.price - side[i]!.price!);
      if (wides[i]! >= least) break;
      const first = apart(side[i - 1]) <= apart(side[i + 1]) ? i - 1 : i;
      side = [...side.slice(0, first), join(side[first]!, side[first + 1]!), ...side.slice(first + 2)];
    }
    sides.push(side);
  }
  return [...sides[0]!, ...(low ? [{ ...low, a: from, b: to - 1 }] : []), ...sides[1]!];
}

/**
 * Turns a price history into a row of buildings. Time runs left to right and height is price.
 * With `across`, the width of the street in units, time stretches where a price didn't last: a house needs room
 * for two windows, and the newest one for the cat. With `even`, or without `across`, every day is equally wide.
 */
export function plan(
  history: Stretch[],
  span: number,
  now: number,
  festivals: Festival[] = [],
  options: { seed?: number; kites?: number; across?: number; even?: boolean } = {},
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
  let blocks: Block[] = [];
  for (const piece of pieces) {
    const last = blocks.at(-1),
      next: Block = { ...piece, lowest: piece === lowPiece, newest: piece === pieces.at(-1) };
    if (
      last &&
      !next.lowest &&
      !last.lowest &&
      last.price !== null &&
      next.price !== null &&
      Math.abs(height(last.price) - height(next.price)) < 0.2
    )
      blocks[blocks.length - 1] = join(last, next);
    else blocks.push(next);
  }

  const { across, even } = options,
    size = across ? sizes(across) : null,
    need = (block: Block) =>
      size ? Math.max(block.newest ? size.newest : 0, block.lowest && range ? size.low : 0, size.least) / across! : 0;
  if (size && even) blocks = settle(blocks, (size.least / across!) * days, (size.low / across!) * days);
  else if (size) blocks = squeeze(blocks, (left) => left.reduce((sum, block) => sum + need(block), 0));
  /** Where each block begins, and then the end of the street. */
  const edges = [0];
  for (const wide of shareOut(blocks.map(daysOf), even ? blocks.map(() => 0) : blocks.map(need)))
    edges.push(edges.at(-1)! + wide);
  edges[blocks.length] = 1;
  /** The left edge of a day. */
  const x = (day: number): number => {
    if (day > now) return 1;
    if (even) return (day - from) / days;
    const i = Math.max(
        0,
        blocks.findLastIndex((block) => block.a <= day),
      ),
      block = blocks[i]!;
    return edges[i]! + ((edges[i + 1]! - edges[i]!) * (day - block.a)) / daysOf(block);
  };

  let nearby = FOOT + 1,
    low = 0;
  const roofs = blocks.flatMap((block, i): Roof[] => {
    const y = block.price === null ? nearby : (nearby = height(block.price)),
      a = edges[i]!,
      wide = edges[i + 1]! - a,
      gap = block.price === null,
      seed = (options.seed ?? 7) * 7 + block.a;
    // A price that held for months is a row of equal houses, not one endless block
    let houses = 1;
    if (size) {
      const each = wide * across!;
      if (gap && each > size.site) houses = Math.round(each / (size.site * 0.75));
      else if (!gap && each > size.house * 1.45) houses = Math.round(each / size.house);
    } else if (!gap && wide > 0.34) houses = Math.round(wide / 0.18);
    const wall = (n: number) => (n === 0 || n === houses ? n : n + ((seed + n * 13) % 10) / 20 - 0.225),
      middle = houses >> 1;
    return Array.from({ length: houses }, (_, n) => {
      const roof: Roof = { a: a + (wide * wall(n)) / houses, b: a + (wide * wall(n + 1)) / houses, y };
      // Nobody knows how high these are, so they don't line up either
      if (gap)
        return { ...roof, gap, y: houses > 1 && !even ? Math.max(FOOT + 0.4, y - ((seed + n * 7) % 4) * 0.24) : y };
      if (!block.lowest || !range || n !== middle) return roof;
      low = (roof.a + roof.b) / 2;
      return { ...roof, low: true };
    });
  });

  const inside = festivals
    .filter((festival) => festival.to >= from && festival.from <= now)
    .map((festival) => ({ name: festival.name, a: x(Math.max(from, festival.from)), b: x(festival.to + 1) }));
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
      ...(lowPiece && { lowest: [x(lowPiece.a), x(lowPiece.b + 1)] as [number, number] }),
      seed: options.seed ?? 7,
      ...(options.kites !== undefined && { kites: options.kites }),
    },
    from,
    to: now,
    days,
    low: lowPiece ? { price: lowPiece.price, first: lowPiece.a, day: lowPiece.b, at: low || x(lowPiece.a) } : null,
    high: highest,
    months,
    festivals: inside.map(({ name, a, b }) => ({ name, at: (a + b) / 2 })),
    priceAt: (at) => {
      if (even) {
        const on = Math.max(from, Math.min(now, from + Math.floor(at * days + 1e-9)));
        return { day: on, price: priceOn(history, on) };
      }
      const i = Math.max(
          0,
          edges.findLastIndex((edge, i) => i < blocks.length && edge <= at),
        ),
        block = blocks[i]!,
        part = (at - edges[i]!) / (edges[i + 1]! - edges[i]!),
        on = Math.max(block.a, Math.min(block.b, block.a + Math.floor(part * daysOf(block) + 1e-9)));
      return { day: on, price: priceOn(history, on) };
    },
    placeOf: (day) => (x(day) + x(day + 1)) / 2,
  };
}
/** Festivals whose names would overlap go into a second row, and those without room there either are left out. */
export function inRows(festivals: Plan['festivals'], wide: number): { name: string; at: number; row: 0 | 1 }[] {
  const ends = [0, 0];
  const inOrder = festivals.toSorted((one, other) => one.at - other.at);
  return inOrder.flatMap(({ name, at }) => {
    const half = 14 + name.length * 3.9,
      middle = Math.max(half + 6, Math.min(wide - half - 6, at * wide)),
      row = ends.findIndex((end) => middle - half >= end);
    if (row < 0) return [];
    ends[row] = middle + half + 6;
    return [{ name, at: middle / wide, row: row as 0 | 1 }];
  });
}
/**
 * The month marks that have room for their names. Months aren't equally wide on a stretched street.
 * One that says the year goes before the others.
 */
export function readable(months: Plan['months'], wide: number): Plan['months'] {
  const kept: { left: number; right: number; month: Plan['months'][number] }[] = [],
    hasYear = ({ label }: { label: string }) => label.includes(' ');
  for (const month of [...months.filter(hasYear), ...months.filter((month) => !hasYear(month))]) {
    const left = month.at * wide,
      right = left + 22 + month.label.length * 8.5;
    if (right < wide + 6 && kept.every((other) => right <= other.left || left >= other.right))
      kept.push({ left, right, month });
  }
  return kept.toSorted((one, other) => one.left - other.left).map(({ month }) => month);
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
const samples = new Map<number, CityData>();
/** The street for pages that aren't about one product. */
export const sampleStreet = (): CityData => {
  const across = acrossOf(innerWidth);
  let street = samples.get(across);
  if (!street) {
    const now = today(),
      shift = now - SAMPLE.at(-1)![1];
    street = plan(
      SAMPLE.map(([from, to, price]) => [from + shift, to + shift, price]),
      330,
      now,
      [{ name: '', from: now - 84, to: now - 66 }],
      { seed: 7, kites: 3, across },
    ).city;
    samples.set(across, street);
  }
  return street;
};
