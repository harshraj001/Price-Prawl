import { env, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { today } from '../../src/shared/days';
import type { ListView, Product } from '../../src/shared/types';
import type { Bindings } from '../../src/worker/env';
import { record, save } from '../../src/worker/record';
import { clearShelves, goRound } from '../../src/worker/round';
import { checkTracked } from '../../src/worker/watching';
import { asked, listing, Visitor } from './world';

const bindings = env as unknown as Bindings;
const visitor = () => new Visitor((url, init) => SELF.fetch(url, init));
const HOUR = 3_600_000;
/** Pretends some time has passed, by making everything in the queue older. */
const wait = (ms: number) =>
  env.DB.prepare('UPDATE products SET checked_at = checked_at - ?1, tried_at = MAX(0, tried_at - ?1)').bind(ms).run();

async function track(who: Visitor, key: string, price = 1000, target = 800): Promise<void> {
  listing(key, { name: `Kettle number ${key} 1.5 L`, price });
  expect((await who.ask(`/products/${key}`)).status).toBe(200);
  expect((await who.ask(`/list/${key}`, { method: 'PUT', body: { target } })).status).toBe(200);
}

describe('the queue', () => {
  it('is not held up by products that no longer exist', async () => {
    const who = visitor(),
      alive = ['63-1', '63-2', '63-3', '63-4', '63-5'],
      dead = ['63-6', '63-7', '63-8'];
    for (const key of alive) await track(who, key);
    // These were tracked while they existed
    for (const key of dead) {
      await track(who, key);
      listing(key, { name: '', price: 0 });
    }
    await env.DB.prepare("UPDATE products SET failures = 50 WHERE key IN ('63-6', '63-7', '63-8')").run();
    await wait(48 * HOUR);
    asked.length = 0;
    for (let round = 0; round < 6; round++) {
      await checkTracked(bindings, 3);
      await wait(HOUR / 12);
    }
    const reads = (keys: string[]) => asked.filter((url) => keys.some((key) => url.endsWith(`-${key}`))).length;
    expect(reads(alive)).toBeGreaterThanOrEqual(10);
    expect(reads(dead)).toBeLessThanOrEqual(6);
  });
  it('moves on before reading, so one bad page is never first twice', async () => {
    const who = visitor();
    for (const key of ['63-1', '63-2']) await track(who, key);
    await wait(HOUR);
    await checkTracked(bindings, 1);
    const [first] = asked.slice(-1);
    await wait(HOUR / 12);
    await checkTracked(bindings, 1);
    expect(asked.at(-1)).not.toBe(first);
  });
  it('skips what nobody waits for', async () => {
    listing('63-1', { name: 'Test Kettle 1.5 L', price: 1000 });
    await visitor().ask('/products/63-1');
    expect(await checkTracked(bindings, 5)).toMatchObject({ checked: 0, failed: 0 });
  });
});

describe('a drop that a visitor sees first', () => {
  it('is told to everyone who waits for it', async () => {
    const who = visitor();
    await track(who, '63-1');
    listing('63-1', { name: 'Test Kettle 1.5 L', price: 750 });
    await wait(HOUR);
    await caches.default.delete('https://prawl.test/nearby/product%2063-1');
    await visitor().ask('/products/63-1');
    const { watches, catches } = (await who.ask<ListView>('/list')).data;
    expect(watches[0]).toMatchObject({ price: 750, caught: true });
    expect(catches).toMatchObject([{ price: 750, target: 800 }]);
    expect((await checkTracked(bindings, 5)).caught).toBe(0);
  });
});

describe('empty lists', () => {
  it('go once nobody has come back for a month, and not before', async () => {
    const who = visitor(),
      users = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())!.n;
    await track(who, '63-1');
    await env.DB.prepare('UPDATE users SET created_at = created_at - ?')
      .bind(90 * 24 * HOUR)
      .run();
    await who.ask('/list/63-1', { method: 'DELETE' });
    await goRound(bindings, 25);
    expect(await users()).toBe(1);
    await env.DB.prepare('UPDATE sessions SET seen_at = seen_at - ?')
      .bind(40 * 24 * HOUR)
      .run();
    await goRound(bindings, 25);
    expect(await users()).toBe(0);
  });
});

describe('the shelves', () => {
  const product = (n: number, checkedAt: number): Product => ({
    key: `63-${n}`,
    name: `Thing ${n}`,
    shop: 'amazon',
    shopName: 'Amazon',
    url: 'https://www.amazon.in/dp/X',
    image: '',
    images: [],
    price: 1000,
    mrp: null,
    inStock: true,
    rating: null,
    ratings: null,
    brand: null,
    history: [],
    offers: [],
    festivals: [],
    coupons: [],
    checkedAt,
    source: 'history',
  });
  it('lose what was looked at longest ago, but never what someone tracks', async () => {
    const now = Date.now(),
      who = visitor();
    await track(who, '63-900');
    await wait(90 * 24 * HOUR);
    for (let n = 1; n <= 6; n++) await env.DB.batch(save(bindings, product(n, now - n * HOUR)));
    expect(await clearShelves(bindings, 4)).toBe(2);
    const { results } = await env.DB.prepare('SELECT key FROM products ORDER BY checked_at DESC').all<{
      key: string;
    }>();
    expect(results.map((row) => row.key)).toEqual(['63-1', '63-2', '63-3', '63-4', '63-900']);
    expect(await clearShelves(bindings, 4)).toBe(0);
  });
  it('keep what we write a price down for every day, because nobody else has that record', async () => {
    const now = Date.now(),
      shop = (letter: string): Product => ({ ...product(1, now - 90 * 24 * HOUR), key: `boat-${letter.repeat(12)}`, source: 'shop' }); // prettier-ignore
    for (const letter of ['a', 'b', 'c']) await env.DB.batch(save(bindings, shop(letter)));
    const wrote = (letter: string, ...daysAgo: number[]) =>
      env.DB.batch(
        daysAgo.map((ago) =>
          env.DB.prepare('INSERT OR REPLACE INTO prices (key, day, price) VALUES (?, ?, 1000)').bind(
            shop(letter).key,
            today() - ago,
          ),
        ),
      );
    await wrote('a', 0, 1, 2, 30); // one of the brand's best sellers
    await env.DB.prepare('DELETE FROM prices WHERE key = ?').bind(shop('b').key).run();
    await wrote('b', 20, 21, 22); // was one, long ago. The third was only looked at once
    expect(await clearShelves(bindings, 0)).toBe(2);
    expect((await env.DB.prepare('SELECT DISTINCT key FROM prices').all()).results).toEqual([{ key: shop('a').key }]);
  });
  it('take a product without anyone being told', async () => {
    expect(await record(bindings, product(1, Date.now()))).toEqual({ caught: 0, believed: true });
  });
});
