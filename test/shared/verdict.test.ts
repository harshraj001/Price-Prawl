import { describe, expect, it } from 'vitest';
import type { Offer, Stretch } from '../../src/shared/types';
import { bestElsewhere, daysAtOrUnder, inShort, judge, otherListing, targets } from '../../src/shared/verdict';

const NOW = 20_800;
const offer = (price: number, more: Partial<Offer> = {}): Offer => ({
  shop: 'Croma',
  name: 'Phone',
  price,
  url: 'https://croma.com/p',
  used: false,
  same: true,
  known: true,
  ...more,
});
/** Prices for the days leading up to today, oldest first. */
const past = (...prices: number[]): Stretch[] =>
  prices.map((price, i) => [NOW - prices.length + 1 + i, NOW - prices.length + 1 + i, price]);
const steady = (days: number, price: number, end = NOW): Stretch[] => [[end - days + 1, end, price]];
const product = (price: number, history: Stretch[], offers: Offer[] = []) => ({
  price,
  history,
  offers,
  shopName: 'Amazon',
  inStock: true,
});

describe('the answer', () => {
  it('says buy at the lowest price in six months, and within 2% of it', () => {
    const history: Stretch[] = [
      [NOW - 100, NOW - 50, 1000],
      [NOW - 49, NOW, 800],
    ];
    expect(judge(product(800, history), NOW).answer).toBe('buy');
    expect(judge(product(816, history), NOW).answer).toBe('buy');
    expect(judge(product(817, history), NOW).answer).toBe('wait');
  });

  it('always has a cheaper day to show when it says wait', () => {
    for (let low = 970; low < 1000; low++) {
      const verdict = judge(product(1000, [...steady(60, 1000, NOW - 1), [NOW, NOW, low]]), NOW);
      expect([low, verdict.answer, verdict.cheaper]).toEqual(low <= 980 ? [low, 'wait', 1] : [low, 'buy', 0]);
    }
  });

  it("doesn't wait for a price it hardly ever had, when today's is clearly below the usual one", () => {
    const after = (dips: number, usual = 42_990, now = 40_990) =>
      judge(
        product(now, past(...Array<number>(140 - dips).fill(usual), ...Array<number>(dips).fill(36_432), now)),
        NOW,
      );
    expect(after(1)).toMatchObject({ answer: 'buy', cheaper: 1, low: 36_432, usual: 42_990, high: 42_990 });
    expect(after(5).answer).toBe('buy'); // 5 of 141 days is under 4%
    expect(after(6).answer).toBe('wait');
    expect(after(1, 40_990).answer).toBe('wait'); // it costs what it always does
    expect(after(1, 42_990, 41_800).answer).toBe('wait'); // 2.8% below isn't clearly less
  });

  it('knows when days are missing', () => {
    expect(judge(product(900, steady(60, 900)), NOW)).toMatchObject({ days: 60, gaps: false });
    expect(judge(product(900, [...steady(60, 900, NOW - 40), ...steady(20, 900)]), NOW)).toMatchObject({ gaps: true });
  });

  it("never says buy when it's sold out, and points to a cheaper shop that has it", () => {
    const history = steady(100, 900);
    expect(judge({ ...product(900, history), inStock: false }, NOW).answer).toBe('wait');
    expect(judge({ ...product(900, history, [offer(870)]), inStock: false }, NOW).answer).toBe('else');
    expect(judge(product(900, history, [offer(870)]), NOW).answer).toBe('buy');
  });

  it('ignores prices older than six months', () => {
    const history: Stretch[] = [
      [NOW - 300, NOW - 200, 400],
      [NOW - 199, NOW, 900],
    ];
    expect(judge(product(900, history), NOW)).toMatchObject({ answer: 'buy', low: 900 });
  });

  it("won't guess from less than 30 days", () => {
    expect(judge(product(900, steady(29, 900)), NOW).answer).toBe('unsure');
    expect(judge(product(900, steady(30, 900)), NOW).answer).toBe('buy');
    expect(judge(product(900, []), NOW)).toMatchObject({ answer: 'unsure', days: 0, low: null, seen: null });
  });

  it("won't judge a price nobody has seen for two weeks", () => {
    expect(judge(product(900, steady(90, 900, NOW - 14)), NOW).answer).toBe('buy');
    expect(judge(product(900, steady(90, 900, NOW - 15)), NOW)).toMatchObject({ answer: 'unsure', old: true });
  });

  it('sends people elsewhere only for a real saving', () => {
    const history = steady(60, 1000);
    expect(judge(product(1000, history, [offer(890)]), NOW).answer).toBe('else');
    expect(judge(product(1000, history, [offer(900)]), NOW).answer).toBe('buy');
  });

  it('counts the days that were cheaper', () => {
    const verdict = judge(product(1000, past(...Array<number>(40).fill(1000), 700, 700, 700, 1000)), NOW);
    expect(verdict).toMatchObject({ answer: 'wait', cheaper: 3, low: 700, usual: 1000, lowDay: NOW - 1 });
  });
});

describe('other shops', () => {
  const at = (offers: Offer[]) => bestElsewhere({ price: 1000, offers, shopName: 'Amazon' })?.price;
  it('never counts used, similar, unknown or same-shop offers', () => {
    expect(at([offer(500, { used: true })])).toBeUndefined();
    expect(at([offer(500, { same: false })])).toBeUndefined();
    expect(at([offer(500, { known: false })])).toBeUndefined();
    expect(at([offer(500, { shop: 'amazon' })])).toBeUndefined();
  });
  it('distrusts a price that is far too low', () => {
    expect(at([offer(120), offer(870)])).toBe(870);
  });
});

describe('other pages of the same shop', () => {
  const at = (offers: Offer[]) => otherListing({ price: 1099, offers, shopName: 'Amazon' })?.price;
  it('are found when they are clearly cheaper, new, and the same thing', () => {
    expect(at([offer(786, { shop: 'amazon' }), offer(900, { shop: 'Amazon' }), offer(700)])).toBe(786);
    expect(at([offer(1090, { shop: 'Amazon' })])).toBeUndefined();
    expect(
      at([offer(786, { shop: 'Amazon', used: true }), offer(786, { shop: 'Amazon', same: false })]),
    ).toBeUndefined();
  });
});

describe('the answer as a message', () => {
  const say = (price: number, offers: Offer[] = [], inStock = true) => {
    const item = { ...product(price, steady(100, price), offers), inStock };
    return inShort(item, judge(item, NOW), 'Kettle');
  };
  it('names the shop and the price it sends people to', () => {
    expect(say(1000)).toBe('Buy it. Kettle is ₹1,000 at Amazon.');
    expect(say(1000, [offer(800)])).toBe("Kettle is ₹800 at Croma. That's ₹200 less than at Amazon.");
    expect(say(1000, [offer(970)], false)).toBe("Kettle is ₹970 at Croma. It's sold out at Amazon.");
    expect(say(1000, [], false)).toBe('Wait. Kettle is ₹1,000 at Amazon, but sold out.');
  });
});

describe('target prices', () => {
  it('suggests prices it really had', () => {
    const history = past(...Array<number>(40).fill(1000), 900, 800, 700, 1000);
    expect(targets({ price: 1000, history }, NOW).map((target) => target.price)).toEqual([900, 800, 700]);
  });
  it('falls back to round reductions when it was never cheaper', () => {
    expect(targets({ price: 1000, history: steady(60, 1000) }, NOW).map((target) => target.price)).toEqual([
      950, 900, 850,
    ]);
  });
  it('always stays below the price, even for something that costs a rupee or two', () => {
    for (const price of [2, 3, 10]) {
      const all = targets({ price, history: [] }, NOW).map((target) => target.price);
      expect(Math.max(...all)).toBeLessThan(price);
      expect(Math.min(...all)).toBeGreaterThan(0);
    }
  });
  it('says how often a price was reached', () => {
    const history = past(500, 600, 700, 800);
    expect(daysAtOrUnder({ history }, 600, NOW)).toBe(2);
    expect(daysAtOrUnder({ history }, 499, NOW)).toBe(0);
  });
});
