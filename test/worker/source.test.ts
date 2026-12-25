import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { today } from '../../src/shared/days';
import type { Daily, Product, Stretch } from '../../src/shared/types';
import { visitNext } from '../../src/worker/brands';
import { prepareGame } from '../../src/worker/daily';
import { hunt } from '../../src/worker/deals';
import type { Bindings } from '../../src/worker/env';
import { writeNote } from '../../src/worker/notes';
import { save } from '../../src/worker/record';
import { getExamples } from '../../src/worker/showcase';
import { restingUntil, sourceFailed, sourceWorks, takeRest } from '../../src/worker/rest';
import { goRound } from '../../src/worker/round';
import { asked, listing, publish, Visitor } from './world';

const bindings = env as unknown as Bindings;
const visitor = new Visitor((url, init) => SELF.fetch(url, init));
const MINUTE = 60_000,
  now = today();
const answerWith = (status: number, ...keys: string[]) => {
  for (const key of keys) publish(`https://history.test/x-price-in-india-${key}`, () => new Response('', { status }));
};
const reads = () => asked.filter((url) => url.startsWith('https://history.test/')).length;
const minutes = async () => Math.round(((await restingUntil(bindings)) ?? Date.now()) / MINUTE - Date.now() / MINUTE);
const restIsOver = () =>
  env.DB.prepare("UPDATE notes SET value = json_set(value, '$.until', ?) WHERE name = 'rest'")
    .bind(Date.now() - 1000)
    .run();
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const name of [`game ${now}`, `examples ${now}`])
    await caches.default.delete(`https://prawl.test/nearby/${encodeURIComponent(name)}`);
});

const LIVELY = [1000, 950, 1000, 900, 1000, 700, 1000, 950, 1000, 980, 1000].map((price, i): Stretch => [
  now - (11 - i) * 14 + 1,
  now - (10 - i) * 14,
  price,
]);
const product = (n: number): Product => ({
  key: `63-${n}`,
  name: `Useful thing ${n}`,
  shop: 'amazon',
  shopName: 'Amazon',
  url: 'https://www.amazon.in/dp/X',
  image: 'https://images.example/p.jpg',
  images: [],
  price: 1000,
  mrp: null,
  inStock: true,
  rating: null,
  ratings: null,
  brand: null,
  history: LIVELY,
  offers: [],
  festivals: [],
  coupons: [],
  checkedAt: Date.now(),
  source: 'history',
});

describe('while the price source wants to be left alone', () => {
  it('there is still a game every day, made from what we have', async () => {
    for (let n = 1; n <= 6; n++) await env.DB.batch(save(bindings, product(n)));
    await takeRest(bindings);
    for (let i = 0; i < 6; i++) await goRound(bindings, 10);
    expect((await visitor.ask<Daily>('/daily')).data).toMatchObject({ day: now, rounds: { length: 5 } });
    expect(reads()).toBe(0);
  });
  it('a game that is late may repeat something from last week, but tomorrow’s may not', async () => {
    for (let n = 1; n <= 5; n++) await env.DB.batch(save(bindings, product(n)));
    const rounds = JSON.stringify([1, 2, 3, 4, 5].map((n) => ({ name: `Useful thing ${n}` })));
    await env.DB.prepare('INSERT INTO games (day, rounds) VALUES (?, ?)').bind(now - 6, rounds).run(); // prettier-ignore
    expect(await prepareGame(bindings, now + 1, true)).toBe(0);
    expect(await prepareGame(bindings, now, true)).toBe(1);
  });
  it('a score counts for the game we hand out, however old it is', async () => {
    const play = async (day: number) =>
      (await visitor.ask('/daily', { method: 'POST', body: { day, score: 300 } })).status;
    const rounds = JSON.stringify([1, 2, 3, 4, 5].map((n) => ({ name: `Useful thing ${n}` })));
    await env.DB.prepare('INSERT INTO games (day, rounds) VALUES (?1, ?3), (?2, ?3)').bind(now - 9, now - 4, rounds).run(); // prettier-ignore
    expect(await play(now - 4)).toBe(200);
    expect(await play(now - 9)).toBe(400);
  });
  it('the home page does not ask for examples', async () => {
    await takeRest(bindings);
    for (let i = 0; i < 3; i++) await visitor.ask('/examples');
    expect(reads()).toBe(0);
  });
  it('an example never says something else than its page', async () => {
    const { key, name, image, price, shop, shopName } = product(1);
    const example = { key, name, image, price, shop, shopName, answer: 'buy' };
    await writeNote(bindings, 'examples', { [key]: { at: Date.now(), tried: Date.now(), example } });
    expect(await getExamples(bindings, now)).toMatchObject([{ key, answer: 'buy' }]);
    const dearer = { ...product(1), price: 1200, history: [...LIVELY.slice(0, -1), [now - 13, now, 1200]] };
    await env.DB.prepare('INSERT INTO products (key, url, data, price, checked_at) VALUES (?, ?, ?, ?, ?)')
      .bind(key, 'x', JSON.stringify(dearer), 1200, Date.now())
      .run();
    expect(await getExamples(bindings, now)).toMatchObject([{ key, answer: 'wait', price: 1200 }]);
  });
  it('one refused example is enough to stop', async () => {
    answerWith(403, '63-69920687', '2-140602153', '2-166257614', '63-118790582');
    await visitor.ask('/examples');
    await vi.waitFor(async () => expect(await minutes()).toBe(15));
    const before = reads();
    await visitor.ask('/examples');
    expect(reads()).toBe(before);
  });
});

describe('how long we leave it alone', () => {
  it('gets longer only when nothing opened in between', async () => {
    await takeRest(bindings);
    await takeRest(bindings); // two jobs that heard the same
    expect(await minutes()).toBe(15);
    await restIsOver();
    await takeRest(bindings);
    expect(await minutes()).toBe(30);
    await sourceWorks(bindings); // answered just before it refused the other job
    expect(await minutes()).toBe(30);
    await restIsOver();
    await sourceWorks(bindings);
    await takeRest(bindings);
    expect(await minutes()).toBe(15);
  });
  it('is nothing for a mistake of our own', async () => {
    for (let i = 0; i < 5; i++) expect(await sourceFailed(bindings, new Error('ours'))).toBe(false);
    expect(await restingUntil(bindings)).toBeNull();
  });
});

describe('an outage', () => {
  const find = (key: string, more = '') =>
    env.DB.prepare(
      `INSERT INTO finds (key, kind, listed, due, usual, off, deal) VALUES (?, 'Phones', ?, 0, 1000, 20, '{}') ${more}`,
    )
      .bind(key, Date.now())
      .run();
  it.each([500, 503])('that answers %i does not cost us the deals, however long it lasts', async (status) => {
    const keys = ['63-1', '63-2', '63-3'];
    for (const key of keys) await find(key);
    answerWith(status, ...keys);
    for (let i = 0; i < 40; i++) {
      await env.DB.prepare('UPDATE finds SET due = 0').run();
      await restIsOver();
      await hunt(bindings, 1);
    }
    await goRound(bindings, 25); // clears out pages that never open
    const { results } = await env.DB.prepare('SELECT key, failures FROM finds').all<{ failures: number }>();
    expect(results).toHaveLength(3);
    expect(Math.max(...results.map((row) => row.failures))).toBeLessThanOrEqual(2);
  });
  it('is noticed after three pages, and then we stop asking', async () => {
    const keys = ['63-1', '63-2', '63-3', '63-4', '63-5'];
    for (const key of keys) await find(key);
    answerWith(502, ...keys);
    for (const minute of [1, 2, 3, 4, 6]) await hunt(bindings, minute);
    expect(reads()).toBe(3);
  });
  it('is not one page that never opens', async () => {
    answerWith(500, '63-1');
    listing('63-2', { name: 'Prestige Electric Kettle 1.5 L', price: 1000, history: [[now - 100, now, 1000]] });
    await find('63-1');
    await find('63-2');
    for (let i = 0; i < 9; i++) {
      for (const minute of [1, 2]) await hunt(bindings, minute);
      await env.DB.prepare('UPDATE finds SET due = 0').run();
    }
    expect(await restingUntil(bindings)).toBeNull();
    await goRound(bindings, 25);
    expect((await env.DB.prepare('SELECT key FROM finds').all()).results).toEqual([{ key: '63-2' }]);
  });
});

it("is healthy when a brand's own shop doesn't answer", async () => {
  await writeNote(bindings, 'round', {});
  expect(await visitNext(bindings)).toMatch(/didn't answer$/);
  await hunt(bindings, 8);
  expect((await visitor.ask<{ ok: boolean; failed: string[] }>('/health')).data).toMatchObject({
    ok: true,
    failed: [],
  });
});
