import { env, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { today } from '../../src/shared/days';
import type { Daily, Product, Stretch } from '../../src/shared/types';
import { playable, prepareGame } from '../../src/worker/daily';
import type { Bindings } from '../../src/worker/env';
import { writeNote } from '../../src/worker/notes';
import { save } from '../../src/worker/record';
import { goRound } from '../../src/worker/round';
import { Visitor } from './world';

const bindings = env as unknown as Bindings;
const visitor = new Visitor((url, init) => SELF.fetch(url, init));
const now = today();
/** Two weeks at each price, ending today. */
const wander = (...prices: number[]): Stretch[] =>
  prices.map((price, i) => [now - (prices.length - i) * 14 + 1, now - (prices.length - i - 1) * 14, price]);
const LIVELY = wander(1000, 950, 1000, 900, 1000, 700, 1000, 950, 1000, 980, 1000);
const product = (n: number, history = LIVELY): Product => ({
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
  history,
  offers: [],
  festivals: [],
  coupons: [],
  checkedAt: Date.now(),
  source: 'buyhatke',
});

describe('the daily game', () => {
  it('only uses prices worth playing with', () => {
    expect(playable(product(1), now)).toMatchObject({ low: 700, high: 1000 });
    expect(playable(product(1, [[now - 170, now, 1000]]), now)).toBeNull();
    expect(playable(product(1, wander(1000, 990, 1000, 990, 1000, 990, 1000, 990)), now)).toBeNull();
    expect(playable({ ...product(1), image: '' }, now)).toBeNull();
    expect(playable({ ...product(1), name: 'Tech IT' }, now)).toBeNull();
  });
  it('fills up a round at a time, without repeats, and then opens', async () => {
    for (let n = 1; n <= 6; n++) await env.DB.batch(save(bindings, product(n)));
    expect((await visitor.ask<Daily>('/daily')).data.rounds).toHaveLength(0);
    for (let n = 1; n <= 5; n++) expect(await prepareGame(bindings, now)).toBe(n);
    expect(await prepareGame(bindings, now)).toBe(5);
    const { rounds } = (await visitor.ask<Daily>('/daily')).data;
    expect(new Set(rounds.map((round) => round.name)).size).toBe(5);
  });
  it('compares scores', async () => {
    const play = async (score: number) =>
      (await visitor.ask<{ better: number; plays: number }>('/daily', { method: 'POST', body: { day: now, score } }))
        .data;
    expect(await play(200)).toEqual({ plays: 1, better: 100 });
    expect(await play(300)).toEqual({ plays: 2, better: 100 });
    expect(await play(250)).toEqual({ plays: 3, better: 50 });
    expect((await visitor.ask('/daily', { method: 'POST', body: { day: now - 5, score: 1 } })).status).toBe(400);
    expect((await visitor.ask('/daily', { method: 'POST', body: { day: now, score: 501 } })).status).toBe(400);
  });
});

it('never lets a browser keep an error', async () => {
  const answer = await SELF.fetch('https://prawl.test/api/deals'); // there are none yet, and the source is down
  expect(answer.ok).toBe(false);
  expect(answer.headers.get('cache-control')).toBe('no-store');
});

describe('the round', () => {
  it('finishes and reports even when the outside world is down', async () => {
    const health = async () => (await visitor.ask<{ ok: boolean; failed: string[]; round: object }>('/health')).data;
    await goRound(bindings, 5); // the turn that reads the deals
    expect(await health()).toMatchObject({ ok: false, failed: ['deals'], round: { tracked: { checked: 0 } } });
    for (const turn of [0, 2, 3, 4, 5]) {
      await goRound(bindings, turn * 5);
      expect(await health()).toMatchObject({ ok: true, failed: [], round: { tracked: { failed: 0 } } });
    }
  });
  it('reads the deals whenever it is their turn, or a timer that is a second early would skip them for an hour', async () => {
    await writeNote(bindings, 'deals', []);
    await goRound(bindings, 35);
    expect((await visitor.ask<{ failed: string[] }>('/health')).data.failed).toEqual(['deals']); // it did try
  });
});
