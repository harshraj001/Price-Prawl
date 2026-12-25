import { calendar, rupees, today } from './days';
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
/** On this share of the days or fewer, a lower price is so rare that waiting for it may take months. */
export const RARE = 0.04;
/** At this much of its usual price, or less, something is clearly cheaper than usual. */
export const CLEARLY_LESS = 0.97;
/** A record that ended longer ago than this says nothing about today. */
export const isOld = (seen: number | null, now: number): boolean => seen === null || now - seen > 14;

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
export const span = (days: number): string => (days >= 170 ? 'six months' : `${days} known days`);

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
    old = isOld(seen, now),
    cheaper = known.filter((d) => compare(d, p.price) === 'less').length,
    // One good day in half a year is no reason to pass up a price that is clearly below the usual one
    fair = cheaper === 0 || (cheaper <= known.length * RARE && p.price <= usual! * CLEARLY_LESS);
  const answer =
    known.length < ENOUGH_DAYS || old
      ? 'unsure'
      : best && best.price < p.price * (p.inStock ? MUCH_LESS : 1)
        ? 'else'
        : p.inStock && fair
          ? 'buy'
          : 'wait'; // also when it's sold out, whatever it cost
  return {
    answer,
    days: known.length,
    gaps: hasGaps(days),
    low,
    lowDay,
    usual,
    high: sorted.at(-1) ?? null,
    cheaper,
    best,
    seen,
    old,
  };
}
type Compared = Pick<Product, 'price' | 'offers' | 'shopName'>;
export const isHere = (offer: Offer, p: Pick<Product, 'shopName'>): boolean =>
  offer.shop.toLowerCase() === p.shopName.toLowerCase();
/** The cheapest new one, if it is clearly cheaper. A price under a third of ours is almost always a different thing. */
const cheapest = (p: Compared, here: boolean): Offer | null =>
  p.offers
    .filter(
      (o) =>
        o.same && o.known && !o.used && isHere(o, p) === here && o.price < p.price * 0.98 && o.price > p.price * 0.34,
    )
    .sort((a, b) => a.price - b.price)[0] ?? null;
/** The best price at a different shop we know. */
export const bestElsewhere = (p: Compared): Offer | null => cheapest(p, false);
/** One shop often sells the same thing on several pages, for one colour or from one seller each. This is the cheapest of the others. */
export const otherListing = (p: Compared): Offer | null => cheapest(p, true);
export const WORDS = { buy: 'Buy it.', wait: 'Wait.', else: 'Not here.', unsure: "Can't say yet." } as const;
/** The answer in a message to someone who hasn't seen the page. */
export function inShort(
  p: Pick<Product, 'price' | 'shopName' | 'inStock'>,
  { answer, best }: Verdict,
  name: string,
): string {
  const here = `${WORDS[answer]} ${name} is ${rupees(p.price)} at ${p.shopName}`;
  if (answer !== 'else' || !best) return p.inStock ? `${here}.` : `${here}, but sold out.`;
  return `${name} is ${rupees(best.price)} at ${best.shop}. ${
    p.inStock ? `That's ${rupees(p.price - best.price)} less than at ${p.shopName}` : `It's sold out at ${p.shopName}`
  }.`;
}
/** Three sensible targets taken from prices it really had. */
export function targets(p: Pick<Product, 'price' | 'history'>, now = today()): { label: string; price: number }[] {
  const under = [
    ...new Set(calendar(p.history, now).filter((d): d is number => d !== null && d < p.price * 0.985)),
  ].sort((a, b) => a - b);
  const t = under.length
    ? [
        { label: 'Small drop', price: under.at(-1)! },
        { label: 'Good price', price: under[under.length >> 1]! },
        { label: 'Six-month low', price: under[0]! },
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
