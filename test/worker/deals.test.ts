import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { today } from '../../src/shared/days';
import type { Deal, ListView, Product, Sale, Stretch } from '../../src/shared/types';
import { asSale, BRANDS, lineUp, publishSales, visitBrand, visitNext } from '../../src/worker/brands';
import {
  asDeal,
  bestKnown,
  hunt,
  lookAround,
  notice,
  oneOfEach,
  pickDeals,
  publishDeals,
  readLists,
} from '../../src/worker/deals';
import type { Bindings } from '../../src/worker/env';
import { goRound } from '../../src/worker/round';
import type { FoundItem } from '../../src/worker/sources/history';
import { kindOf, TOPICS } from '../../src/worker/topics';
import { asked, listing, publish, results, Visitor } from './world';

vi.setConfig({ testTimeout: 15_000 });

const bindings = env as unknown as Bindings;
const visitor = () => new Visitor((url, init) => SELF.fetch(url, init));
const HOUR = 3_600_000,
  now = today();
const past = (usual: number, days = 100): Stretch[] => [[now - days, now, usual]];
/** Forgets what was kept near the visitor, and makes everything in the queue due. */
const later = async (ms = 0) => {
  for (const name of ['deals', 'deals few', 'sales', 'sales few'])
    await caches.default.delete(`https://prawl.test/nearby/${encodeURIComponent(name)}`);
  if (ms) await env.DB.prepare('UPDATE finds SET due = due - ?').bind(ms).run();
};
const deals = async () => (await visitor().ask<{ deals: Deal[]; known: number }>('/deals')).data;
beforeEach(() => later());

describe('what counts as a deal', () => {
  const product: Product = {
    key: '63-1',
    name: 'Prestige Electric Kettle 1.5 L',
    shop: 'amazon',
    shopName: 'Amazon',
    url: 'https://www.amazon.in/dp/X',
    image: 'https://images.example/p.jpg',
    images: [],
    price: 800,
    mrp: 4000,
    inStock: true,
    rating: 4.2,
    ratings: 900,
    brand: null,
    history: past(1000),
    offers: [],
    festivals: [],
    coupons: [],
    checkedAt: Date.now(),
    source: 'history',
  };
  it('is measured against what it normally costs', () => {
    expect(asDeal(product, 'Kitchen')).toMatchObject({ usual: 1000, off: 20, low: 800, high: 1000, group: 'Kitchen' });
    expect(asDeal({ ...product, price: 950 }, 'Kitchen')).toBeNull();
    // The shop still says 80% off, but this is what it always costs
    expect(asDeal({ ...product, history: past(800) }, 'Kitchen')).toBeNull();
  });
  it('starts at exactly eight percent, here and in the database', async () => {
    expect(asDeal({ ...product, price: 920 }, 'Kitchen')).toMatchObject({ off: 8 });
    expect(asDeal({ ...product, price: 921 }, 'Kitchen')).toBeNull();
    const { words, pos } = TOPICS[0]!,
      seen = async (price: number) => {
        await env.DB.prepare(
          'INSERT OR REPLACE INTO finds (key, kind, listed, due, usual) VALUES (?, ?, 0, 9e15, 1000)',
        )
          .bind(`${pos}-1`, 'Phones')
          .run();
        results(words, pos, [
          { pos, internalPid: 1, price, prod: 'Samsung Galaxy number 1, Blue', popularity: 1, ln: 1 },
        ]);
        await hunt(bindings, TOPICS.length * 10);
        return env.DB.prepare('SELECT due < 9e15 AS soon FROM finds').first('soon');
      };
    expect([await seen(921), await seen(920)]).toEqual([0, 1]);
  });
  it('is never something we can not judge, buy, or recommend', () => {
    expect(asDeal({ ...product, history: past(1000, 12) }, 'Kitchen')).toBeNull();
    expect(asDeal({ ...product, inStock: false }, 'Kitchen')).toBeNull();
    expect(asDeal({ ...product, price: 90 }, 'Kitchen')).toBeNull();
    expect(asDeal({ ...product, name: 'Glass for Prestige Kettle' }, 'Kitchen')).toBeNull();
    expect(asDeal({ ...product, name: 'Prestige Kettle 1.5 L (Refurbished)' }, 'Kitchen')).toBeNull();
    const offer = { shop: 'Flipkart', name: product.name, price: 600, url: 'https://x.in', known: true, used: false };
    expect(asDeal({ ...product, offers: [{ ...offer, same: true }] }, 'Kitchen')).toBeNull();
  });
  it('comes with half a year of prices small enough for a card', () => {
    const { trend } = asDeal({ ...product, history: [[now - 60, now - 31, 1000], [now - 30, now - 1, 1200]] }, 'Kitchen')!; // prettier-ignore
    expect(trend).toHaveLength(36);
    expect(trend).toMatch(/^\.+[^.]+0$/); // nobody looked at first, and it ends at its lowest
  });
});

describe('the order of deals', () => {
  const deal = (name: string, more: Partial<Deal> = {}): Deal => ({
    key: `63-${name.length}`,
    name,
    image: 'x',
    price: 1000,
    shop: 'amazon',
    shopName: 'Amazon',
    usual: 2000,
    off: 30,
    group: name,
    low: 900,
    high: 2100,
    days: 100,
    mrp: null,
    rating: null,
    ratings: null,
    trend: '',
    checkedAt: 0,
    ...more,
  });
  const names = (...all: Deal[]) => pickDeals(all).map(({ name }) => name);
  it('puts the best first: a big drop, at its lowest, that people like', () => {
    expect(
      names(
        deal('Small', { off: 12 }),
        deal('Big', { off: 50 }),
        deal('Lowest', { low: 1000 }),
        deal('Liked', { rating: 4.4, ratings: 100_000 }),
      ),
    ).toEqual(['Big', 'Liked', 'Lowest', 'Small']);
  });
  it('lists the same thing once, whatever its colour', () => {
    expect(names(deal('Revoltt Smartwatch (Beige Strap)'), deal('Revoltt Smartwatch (Blue Strap)'))).toHaveLength(1);
    expect(names(deal('Galaxy S25 5G (Mint)', { price: 900 }), deal('Galaxy S25 5G (Mint)'))).toHaveLength(2);
  });
  it('puts what the source only reports after everything we checked', () => {
    const reported = deal('Reported', { off: 80, days: null });
    expect(names(reported, deal('Small', { off: 9 }), deal('Big', { off: 50 }))).toEqual(['Big', 'Small', 'Reported']);
    // The same thing from both: ours counts
    expect(pickDeals([{ ...reported, name: 'Big' }, deal('Big', { off: 50 })])).toMatchObject([{ days: 100 }]);
  });
  it('gives the home page one of each kind, then the next best, and only what we checked', () => {
    const all = [
      ...Array.from({ length: 6 }, (_, i) => deal(`Phone ${i}`, { group: 'Phones' })),
      ...['Kitchen', 'Shoes', 'Bags', 'Home', 'Sport'].map((group) => deal(group)),
    ];
    expect(oneOfEach(all).map(({ name }) => name)).toEqual(['Phone 0', 'Kitchen', 'Shoes', 'Bags', 'Home', 'Sport', 'Phone 1', 'Phone 2']); // prettier-ignore
    expect(oneOfEach([deal('Reported', { days: null })])).toEqual([]);
  });
  it('does not start with ten of a kind', () => {
    const phones = Array.from({ length: 10 }, (_, i) => deal(`Phone ${i}`, { group: 'Phones', off: 40 }));
    expect(names(...phones, deal('Kettle', { group: 'Kitchen', off: 32 })).indexOf('Kettle')).toBeLessThan(5);
  });
});

it('keeps the best-known things a search was about', () => {
  const item = (name: string, fame: number, sort = 1): FoundItem => ({
    pos: 63,
    ip: fame,
    pid: '',
    link: '',
    name,
    image: '',
    price: 500,
    fame,
    sort, // prettier-ignore
  });
  const fryers = Array.from({ length: 9 }, (_, i) => item(`Fryer number ${i} by a brand`, i));
  const found = bestKnown(
    [...fryers, item('A hundred paper liners', 999, 2), item('Fryer number 3 by a brand, Red', 50)],
    3,
  );
  expect(found.map(({ fame }) => fame)).toEqual([50, 8, 7]);
});
it('looks for things of every kind, only in shops it can read', () => {
  expect(new Set(TOPICS.slice(0, 17).map(({ kind }) => kind)).size).toBe(17);
  expect(TOPICS.every(({ pos }) => pos > 0)).toBe(true);
  expect(new Set(BRANDS.map(({ id }) => id)).size).toBe(55);
});

describe('the hunt', () => {
  const { words, pos, kind } = TOPICS[0]!;
  const found = (ip: number, price: number) => ({
    pos,
    internalPid: ip,
    price,
    prod: `Samsung Galaxy number ${ip}, Blue`,
    popularity: 100 - ip,
    ln: 1,
    pid: `P${ip}`,
    link: '',
    image: '', // prettier-ignore
  });
  it('searches, reads each find, and shows only what is really cheaper', async () => {
    results(words, pos, [found(1, 800), found(2, 1000)]);
    listing(`${pos}-1`, { name: 'Samsung Galaxy number 1, Blue', price: 800, history: past(1000) });
    listing(`${pos}-2`, { name: 'Samsung Galaxy number 2, Blue', price: 1000, history: past(1000) });
    await hunt(bindings, TOPICS.length * 10); // a search
    for (const minute of [1, 2, 3]) await hunt(bindings, minute);
    expect(asked.filter((url) => url.includes('x-price'))).toHaveLength(2);
    await hunt(bindings, 5);
    const { deals: shown, known } = await deals();
    expect(shown).toMatchObject([{ key: `${pos}-1`, price: 800, usual: 1000, off: 20, group: kind }]);
    expect(known).toBe(2);
    expect((await visitor().ask<{ deals: Deal[] }>('/deals?few')).data.deals).toHaveLength(1);
  });
  it('looks again sooner when a search shows a new price, and drops a deal that is over', async () => {
    results(words, pos, [found(1, 1000)]);
    listing(`${pos}-1`, { name: 'Samsung Galaxy number 1, Blue', price: 1000, history: past(1000) });
    await hunt(bindings, TOPICS.length * 10);
    await hunt(bindings, 1);
    results(words, pos, [found(1, 700)]);
    listing(`${pos}-1`, { name: 'Samsung Galaxy number 1, Blue', price: 700, history: past(1000) });
    await hunt(bindings, 2); // not due
    expect(await publishDeals(bindings)).toBe(0);
    await caches.default.delete(`https://history.test/search?product=${encodeURIComponent(words)}&pos=${pos}`);
    await hunt(bindings, TOPICS.length * 10);
    await hunt(bindings, 3);
    expect(await publishDeals(bindings)).toBe(1);
    listing(`${pos}-1`, { name: 'Samsung Galaxy number 1, Blue', price: 990, history: past(1000) });
    await later(11 * HOUR);
    await hunt(bindings, 4);
    expect(await publishDeals(bindings)).toBe(0);
  });
  it('forgets pages that are gone, and does not keep trying broken ones', async () => {
    results(words, pos, [found(1, 800), found(2, 800)]);
    publish(`https://history.test/x-price-in-india-${pos}-2`, () => new Response('', { status: 500 }));
    await hunt(bindings, TOPICS.length * 10);
    expect(await lookAround(bindings, 5)).toMatchObject({ read: 0, failed: 2 });
    expect(await lookAround(bindings, 5)).toMatchObject({ failed: 0 });
    const { results: left } = await env.DB.prepare('SELECT key, failures FROM finds').all();
    expect(left).toEqual([{ key: `${pos}-2`, failures: 1 }]);
  });
});

describe('new finds', () => {
  it('get their turn, however many deals there are', async () => {
    const add = (key: string, off: number) =>
      env.DB.prepare(
        "INSERT INTO finds (key, kind, listed, due, usual, off, deal) VALUES (?, 'Phones', 0, 0, ?, ?, '{}')",
      )
        .bind(key, off ? 1000 : null, off)
        .run();
    for (let n = 1; n <= 8; n++) await add(`63-${n}`, 20);
    for (let n = 11; n <= 18; n++) await add(`63-${n}`, 0);
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18])
      listing(`63-${n}`, { name: `Prestige Kettle number ${n}`, price: 800, history: past(1000) });
    for (const minute of [1, 2, 3, 4, 6, 7]) await hunt(bindings, minute);
    const read = asked.map((url) => Number(url.split('-').at(-1)));
    expect(read).toHaveLength(6);
    expect(read.filter((n) => n > 10)).toHaveLength(2);
  });
});

describe('when the price source refuses', () => {
  const refuse = (key: string) =>
    publish(`https://history.test/x-price-in-india-${key}`, () => new Response('', { status: 403 }));
  const reads = () => asked.filter((url) => url.startsWith('https://history.test/')).length;
  it('stops asking on its own, for longer each time', async () => {
    const { words, pos } = TOPICS[0]!;
    results(words, pos, [1, 2, 3].map((ip) => ({ pos, internalPid: ip, price: 800, prod: `Samsung Galaxy number ${ip}`, popularity: 1, ln: 1 }))); // prettier-ignore
    for (const ip of [1, 2, 3]) refuse(`${pos}-${ip}`);
    await hunt(bindings, TOPICS.length * 10);
    const before = reads();
    for (const minute of [1, 2, 3, 4, 6, 10]) await hunt(bindings, minute);
    expect(reads()).toBe(before + 1);
    const until = async () => (await visitor().ask<{ ok: boolean; resting: number }>('/health')).data.resting;
    expect((await until()) - Date.now()).toBeLessThanOrEqual(15 * 60_000);
    await env.DB.prepare("UPDATE notes SET value = json_set(value, '$.until', ?) WHERE name = 'rest'")
      .bind(Date.now() - 1000)
      .run();
    await hunt(bindings, 7);
    expect(reads()).toBe(before + 2);
    expect((await until()) - Date.now()).toBeGreaterThan(20 * 60_000);
    // It wasn't the products' fault
    expect(await env.DB.prepare('SELECT MAX(failures) AS most FROM finds').first()).toEqual({ most: 0 });
  });
  it('leaves tracked products alone too, except at shops we read ourselves', async () => {
    const who = visitor(),
      own = 'https://boat-lifestyle.com/products/rockerz';
    for (const key of ['63-1', '63-2']) {
      listing(key, { name: `Kettle number ${key} 1.5 L`, price: 1000 });
      await who.ask(`/products/${key}`);
      await who.ask(`/list/${key}`, { method: 'PUT', body: { target: 800 } });
      refuse(key);
    }
    publish(`${own}.js`, () => Response.json({ title: 'boAt Rockerz 450', available: true, variants: [{ id: 1, price: 99900, available: true }] })); // prettier-ignore
    const { key } = (await who.ask<{ key: string }>(`/find?q=${encodeURIComponent(own)}`)).data;
    await who.ask(`/products/${key}`);
    await who.ask(`/list/${key}`, { method: 'PUT', body: { target: 500 } });
    await env.DB.prepare('UPDATE products SET checked_at = checked_at - ?').bind(HOUR).run();
    asked.length = 0;
    await goRound(bindings, 5);
    await goRound(bindings, 10);
    await goRound(bindings, 15);
    expect(asked.filter((url) => url.includes('x-price'))).toHaveLength(1);
    expect(asked).toContain(`${own}.js`);
    // What a visitor asks for still goes through
    listing('63-9', { name: 'Kettle number nine 1.5 L', price: 500 });
    expect((await who.ask('/products/63-9')).status).toBe(200);
  });
});

describe("the source's own lists", () => {
  const list = (price: number, liked = { rating: 4.1, rating_count: 4886 }) =>
    publish('https://history.test/genericDeals/', () =>
      Response.json({
        data: [{ id: 'smartphones', products: [{ pos: 2, internalPID: 7, prod: 'Ai+ Nova 2 Pro 5G (Red, 128 GB)', image: 'https://images.example/p.jpg', price, avg: 17795.5, ...liked }] }, { id: 'something new', products: [{ pos: 2, internalPID: 8, prod: 'Who knows what this is', image: 'x', price: 1, avg: 2 }] }], // prettier-ignore
      }),
    );
  it('fill the page of a new site right away', async () => {
    list(14_999);
    expect((await deals()).deals).toMatchObject([
      { key: '2-7', price: 14_999, usual: 17_796, off: 16, group: 'Phones', low: null, trend: '', ratings: 4886 },
    ]);
  });
  it('do not reach the home page, where nothing says that they are only reported', async () => {
    list(14_999);
    expect((await visitor().ask<{ deals: Deal[] }>('/deals?few')).data.deals).toEqual([]);
    expect((await deals()).deals).toHaveLength(1);
  });
  it.each([
    ['back at its usual price', { price: 17_990 }],
    ['sold out', { inStock: false }],
    ['without a record', { history: [] }],
  ])('are corrected by a visitor who finds it %s', async (_, more) => {
    list(14_999);
    await readLists(bindings);
    expect(await publishDeals(bindings)).toBe(1);
    const page = { key: '2-7', name: 'Ai+ Nova 2 Pro 5G (Red, 128 GB)', shop: 'flipkart', shopName: 'Flipkart', url: 'x', image: 'x', images: [], price: 14_999, mrp: null, inStock: true, rating: 4, ratings: 900, brand: null, source: 'history', history: past(17_990), offers: [], festivals: [], coupons: [], checkedAt: Date.now(), ...more } as Product; // prettier-ignore
    await notice(bindings, page);
    expect(await publishDeals(bindings)).toBe(0);
    await readLists(bindings);
    expect(await publishDeals(bindings)).toBe(0);
  });
  it('do not take -1 for a rating', async () => {
    list(14_999, { rating: -1, rating_count: -1 });
    expect((await deals()).deals).toMatchObject([{ rating: null, ratings: null }]);
  });
  it('stay up on a new site until the hunt has something to say', async () => {
    const old = JSON.stringify({ deals: [{ key: '2-7' }], known: 0 });
    await env.DB.prepare("INSERT INTO notes (name, value, at) VALUES ('deals', ?, ?)").bind(old, Date.now()).run();
    expect(await publishDeals(bindings)).toBe(0);
    expect((await deals()).deals).toHaveLength(1);
  });
  it('count until we have read the product ourselves', async () => {
    list(14_999);
    await readLists(bindings);
    expect(await publishDeals(bindings)).toBe(1);
    listing('2-7', { name: 'Ai+ Nova 2 Pro 5G (Red, 128 GB)', price: 14_999, history: past(15_200) });
    expect(await lookAround(bindings, 2)).toEqual({ read: 1, deals: 0, failed: 0 });
    await readLists(bindings);
    expect(await publishDeals(bindings)).toBe(0);
    // Half a day after it should have been read again, the list is the best we have
    await later(90 * HOUR);
    await readLists(bindings);
    expect(await publishDeals(bindings)).toBe(1);
  });
});

describe('what visitors look up', () => {
  it('goes on the page when many people know it and it is cheaper than usual', async () => {
    const page = (price: number, ratings: number) => ({ ...product, price, ratings, history: past(1500) }), // prettier-ignore
      product: Product = { key: '63-5', name: 'boAt Airdopes 141 Bluetooth Earbuds', shop: 'amazon', shopName: 'Amazon', url: 'https://www.amazon.in/dp/B09N3ZNHTY', image: 'https://images.example/a.jpg', images: [], price: 999, mrp: 4490, inStock: true, rating: 4, ratings: 900, brand: 'boAt', source: 'history', history: [], offers: [], checkedAt: Date.now() } as unknown as Product; // prettier-ignore
    await notice(bindings, page(999, 40)); // hardly anyone knows it
    expect(await publishDeals(bindings)).toBe(0);
    await notice(bindings, page(999, 900));
    await publishDeals(bindings);
    expect((await deals()).deals).toMatchObject([
      { key: '63-5', off: 33, usual: 1500, group: 'Headphones and speakers' },
    ]);
    await later();
    await notice(bindings, page(1490, 900)); // it's over
    await publishDeals(bindings);
    expect((await deals()).deals).toEqual([]);
  });
  it('leaves alone what the hunt found, even when few people rated it', async () => {
    const page = { key: '63-5', name: 'Prestige Something Nice', shop: 'amazon', shopName: 'Amazon', url: 'x', image: 'x', images: [], price: 999, mrp: null, inStock: true, rating: 4, ratings: 3, brand: null, source: 'history', history: past(1500), offers: [], festivals: [], coupons: [], checkedAt: Date.now() } as unknown as Product; // prettier-ignore
    await env.DB.prepare("INSERT INTO finds (key, kind, listed, due) VALUES ('63-5', 'Kitchen', 0, 0)").run();
    await notice(bindings, page);
    await publishDeals(bindings);
    expect((await deals()).deals).toMatchObject([{ key: '63-5', group: 'Kitchen', off: 33 }]);
  });
  it("stays off when the product's own page can't say whether it is a good price", async () => {
    const page = { key: '63-5', name: 'boAt Airdopes 141 Bluetooth Earbuds', shop: 'amazon', shopName: 'Amazon', url: 'x', image: 'x', images: [], price: 999, mrp: null, inStock: true, rating: 4, ratings: 900, brand: null, source: 'history', history: [[now - 150, now - 40, 1500]], offers: [], festivals: [], coupons: [], checkedAt: Date.now() } as unknown as Product; // prettier-ignore
    listing('63-5', { name: page.name, price: 999, history: page.history });
    await visitor().ask('/products/63-5');
    await notice(bindings, page);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM finds').first('n')).toBe(0);
  });
  it.each([
    ['Apple iPhone 16 128 GB: 5G Mobile Phone with Camera Control', 'Phones'],
    ['ASUS TUF Gaming F15 Laptop', 'Laptops and tablets'],
    ['Safari 32 L Laptop Backpack', 'Bags'],
    ['Titan Crest Smart Watch with AMOLED Display', 'Watches'],
    ['Dolo 650 Tablet, 15 tablets', null],
  ])('knows that "%s" belongs to %s', (name, kind) => {
    expect(kindOf(name)).toBe(kind);
  });
});

describe('sales at the brands', () => {
  const turn = BRANDS.findIndex(({ id }) => id === 'boat'),
    page = 'https://boat-lifestyle.com/collections/best-sellers/products.json?limit=30';
  const thing = (handle: string, price: string, before: string | null, available = true) => ({
    handle,
    title: `Rockerz ${handle}`,
    vendor: 'boAt',
    images: [{ src: 'https://cdn.shopify.com/p.jpg' }], // prettier-ignore
    variants: [{ price: '1.00', compare_at_price: null, available: false }, { price, compare_at_price: before, available }], // prettier-ignore
  });
  const shelf = (...products: object[]) => publish(page, () => Response.json({ products }));
  const sales = async () => {
    await later();
    await publishSales(bindings);
    return (await visitor().ask<{ sales: Sale[] }>('/sales')).data.sales;
  };
  it('shows what is reduced and in stock, under the name of the brand', async () => {
    shelf(thing('450', '999.00', '3990.00'), thing('550', '1999.00', null), thing('650', '500.00', '900.00', false));
    expect(await visitBrand(bindings, turn)).toBe('boat: 1 of 2');
    const [sale, ...others] = await sales();
    expect(others).toEqual([]);
    expect(sale).toMatchObject({ name: 'boAt Rockerz 450', price: 999, printed: 3990, off: 75, group: 'Electronics', was: null }); // prettier-ignore
    // The card opens a page, and it's the same product someone would get by pasting the link
    shelf();
    const link = encodeURIComponent('https://boat-lifestyle.com/products/450?utm_source=x'),
      pasted = await visitor().ask<{ key: string }>(`/find?q=${link}`);
    expect(pasted.data.key).toBe(sale!.key);
    expect((await visitor().ask(`/products/${sale!.key}`)).status).toBe(200);
  });
  it('remembers a higher price it saw itself, and forgets a sale that ended', async () => {
    shelf(thing('450', '1499.00', '3990.00'));
    await visitBrand(bindings, turn);
    await env.DB.prepare('UPDATE prices SET day = day - 2').run();
    shelf(thing('450', '999.00', '3990.00'));
    await caches.default.delete(page);
    await visitBrand(bindings, turn);
    expect(await sales()).toMatchObject([{ price: 999, was: 1499 }]);
    shelf(thing('450', '3990.00', null));
    await visitBrand(bindings, turn);
    expect(await sales()).toEqual([]);
  });
  it('does not touch a tracked product, so nobody misses a drop', async () => {
    const who = visitor();
    shelf(thing('450', '999.00', '3990.00'));
    await visitBrand(bindings, turn);
    const [{ key }] = (await sales()) as [Sale];
    await who.ask(`/products/${key}`);
    await who.ask(`/list/${key}`, { method: 'PUT', body: { target: 900 } });
    shelf(thing('450', '850.00', '3990.00'));
    await visitBrand(bindings, turn);
    expect((await who.ask<ListView>('/list')).data.watches[0]).toMatchObject({ price: 999, caught: false });
  });
  it('become real deals once we know what they normally cost', async () => {
    shelf(thing('450', '999.00', '3990.00'));
    await visitBrand(bindings, turn);
    const [{ key }] = (await sales()) as [Sale];
    await env.DB.batch(
      Array.from({ length: 40 }, (_, i) =>
        env.DB.prepare('INSERT INTO prices (key, day, price) VALUES (?, ?, 1500)').bind(key, now - i - 1),
      ),
    );
    await visitBrand(bindings, turn);
    publish('https://boat-lifestyle.com/products/450.js', () => Response.json({ title: 'boAt Rockerz 450', available: true, featured_image: 'https://cdn.shopify.com/p.jpg', variants: [{ id: 1, price: 99900, available: true }] })); // prettier-ignore
    expect(await lookAround(bindings, 1)).toEqual({ read: 1, deals: 1, failed: 0 });
    await publishDeals(bindings);
    expect((await deals()).deals).toMatchObject([{ key, price: 999, usual: 1500, off: 33, group: 'Brand shops' }]);
  });
  it('visits the brand it has not seen for longest, and then leaves it alone', async () => {
    const started = Date.now(),
      hour = 3_600_000;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { id } = BRANDS[turn]!;
    await env.DB.prepare("INSERT INTO notes (name, value, at) VALUES ('brands', ?, 0)")
      .bind(
        JSON.stringify(
          Object.fromEntries(BRANDS.map((brand) => [brand.id, started - (brand.id === id ? 7 : 5) * hour])),
        ),
      ) // prettier-ignore
      .run();
    shelf(thing('450', '999.00', '3990.00'));
    expect(await visitNext(bindings)).toBe('boat: 1 of 1');
    expect(await visitNext(bindings)).toBe('all brands visited');
  });
  it('opens with other brands each day, those with a real list of best sellers first', () => {
    const days = [now, now + 1, now + 2].map(lineUp);
    expect(lineUp(now)).toEqual(days[0]);
    expect(new Set(days.map(([first]) => first)).size).toBeGreaterThan(1);
    for (const day of days) {
      expect(new Set(day).size).toBe(BRANDS.length);
      expect(day.indexOf('hammer')).toBeGreaterThan(day.indexOf('boat')); // Hammer keeps no such list
    }
  });
  it("puts everyone's first before anyone's second, once each, and a few on the home page", async () => {
    const sale = (shop: string, name: string, place: number, price = 500) =>
      env.DB.prepare('INSERT INTO sales (key, shop, place, sale, seen_at) VALUES (?, ?, ?, ?, ?)')
        .bind(`${shop} ${name} ${place}`, shop, place, JSON.stringify({ shop, name, price }), Date.now())
        .run();
    await sale('hammer', 'Watch', 0);
    await sale('boat', 'Rockerz', 0);
    await sale('boat', 'Rockerz', 1); // in blue
    await sale('boat', 'Rockerz', 2, 600);
    for (let i = 3; i < 12; i++) await sale('boat', `Thing ${i}`, i);
    const all = await sales();
    expect(all.slice(0, 3)).toMatchObject([
      { shop: 'boat', price: 500, best: true },
      { shop: 'hammer', best: false },
      { shop: 'boat', price: 600 },
    ]);
    expect(all).toHaveLength(12);
    expect((await visitor().ask<{ sales: Sale[] }>('/sales?few')).data.sales).toEqual(all.slice(0, 8));
  });
  it('leaves out what the brand did not reduce', () => {
    const product = { price: 500, mrp: null, inStock: true, image: 'x', name: 'x' } as unknown as Product;
    expect(asSale(product, 'Home', null)).toBeNull();
    expect(asSale({ ...product, mrp: 520 }, 'Home', null)).toBeNull();
    expect(asSale({ ...product, mrp: 1000 }, 'Home', 510)).toMatchObject({ off: 50, was: null });
  });
});
