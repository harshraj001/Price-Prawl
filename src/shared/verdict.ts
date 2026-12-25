import { calendar, today } from './days';
import type { Offer, Product, Verdict } from './types';

/** Fewer days than this and we won't pretend to know. */
export const ENOUGH_DAYS = 30;
/** Close enough to the lowest price to count as the lowest. */
export const NEAR_LOW = 1.02;
/** How an old price compares with today's. A difference of 2% is no difference. */
export const compare = (old: number, now: number): 'less' | 'same' | 'more' =>
  old * NEAR_LOW < now ? 'less' : old > now * NEAR_LOW ? 'more' : 'same';
/** Another shop has to be this much cheaper before we send anyone there. */
export const MUCH_LESS = 0.9;

/** Whether days are missing after the first one with a price. */
export const hasGaps = (days: (number | null)[]): boolean =>
  days
    .slice(
      Math.max(
        0,
        days.findIndex((day) => day !== null),
      ),
    )
    .includes(null);
/** "The last 180 days" would be wrong when nobody looked on some of them. */
export const daysInWords = (days: number, gaps: boolean): string =>
  gaps ? `${days} known days` : `the last ${days} days`;

/** How far back we can look: "six months" is only true when we know nearly all of it. */
export const span = (days: number): string => (days >= 170 ? 'six months' : `${days} days`);

export function judge(
  p: Pick<Product, 'price' | 'history' | 'offers' | 'shopName' | 'inStock'>,
  now = today(),
  /** The last day in the source's own record, when `history` also holds a reading of ours. */
  seen = p.history.at(-1)?.[1] ?? null,
): Verdict {
  const days = calendar(p.history, now),
    known = days.filter((d): d is number => d !== null),
    sorted = [...known].sort((a, b) => a - b);
  const low = sorted.length ? Math.min(sorted[0]!, p.price) : null,
    usual = sorted.length ? sorted[sorted.length >> 1]! : null;
  let lowDay: number | null = null;
  if (low !== null)
    for (let i = days.length - 1; i >= 0; i--)
      if (days[i] !== null && days[i]! <= low) {
        lowDay = now - days.length + 1 + i;
        break;
      }
  const best = bestElsewhere(p),
    old = seen === null || now - seen > 14;
  const answer =
    known.length < ENOUGH_DAYS || old
      ? 'unsure'
      : best && best.price < p.price * (p.inStock ? MUCH_LESS : 1)
        ? 'else'
        : p.inStock && compare(low!, p.price) !== 'less'
          ? 'buy'
          : 'wait'; // also when it's sold out, whatever it cost
  return {
    answer,
    days: known.length,
    gaps: hasGaps(days),
    low,
    lowDay,
    usual,
    cheaper: known.filter((d) => compare(d, p.price) === 'less').length,
    best,
    seen,
    old,
  };
}
/** The cheapest new one at a different shop we know, if it is clearly cheaper. A price under a third of ours is almost always a different thing. */
export function bestElsewhere(p: Pick<Product, 'price' | 'offers' | 'shopName'>): Offer | null {
  return (
    p.offers
      .filter(
        (o) =>
          o.same &&
          o.known &&
          !o.used &&
          o.shop.toLowerCase() !== p.shopName.toLowerCase() &&
          o.price < p.price * 0.98 &&
          o.price > p.price * 0.34,
      )
      .sort((a, b) => a.price - b.price)[0] ?? null
  );
}
export const WORDS = { buy: 'Buy it.', wait: 'Wait.', else: 'Not here.', unsure: "Can't say yet." } as const;
/** Three sensible targets taken from prices it really had. */
export function targets(p: Pick<Product, 'price' | 'history'>, now = today()): { label: string; price: number }[] {
  const under = [
    ...new Set(calendar(p.history, now).filter((d): d is number => d !== null && d < p.price * 0.985)),
  ].sort((a, b) => a - b);
  const t = under.length
    ? [
        { label: 'Small drop', price: under.at(-1)! },
        { label: 'Good price', price: under[under.length >> 1]! },
        { label: 'Lowest seen', price: under[0]! },
      ]
    : [
        { label: '5% less', price: p.price * 0.95 },
        { label: '10% less', price: p.price * 0.9 },
        { label: '15% less', price: p.price * 0.85 },
      ];
  return t
    .map((x) => ({ ...x, price: Math.max(1, Math.min(p.price - 1, Math.round(x.price))) }))
    .filter((x, i, l) => l.findIndex((y) => y.price === x.price) === i);
}
/** How many known days were at or under a price. */
export const daysAtOrUnder = (p: Pick<Product, 'history'>, price: number, now = today()): number =>
  calendar(p.history, now).filter((d) => d !== null && d <= price).length;
