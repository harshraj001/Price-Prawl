import { env, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ProductView } from '../../src/shared/types';
import { asked, listing, Visitor } from './world';

const visitor = () => new Visitor((url, init) => SELF.fetch(url, init));
const settle = () => new Promise((done) => setTimeout(done, 30));

describe('answers that are the same for everyone', () => {
  it('are given again without asking the shop or the database', async () => {
    listing('63-2001', { name: 'Test Lamp', price: 500 });
    await visitor().ask('/products/63-2001');
    await settle();
    await env.DB.prepare('DELETE FROM products').run();
    const { data } = await visitor().ask<ProductView>('/products/63-2001');
    expect(data.product.price).toBe(500);
    expect(asked).toHaveLength(1);
  });
  it('are not kept while they are incomplete', async () => {
    const who = visitor();
    expect((await who.ask<{ rounds: [] }>('/daily')).data.rounds).toHaveLength(0);
    await settle();
    const round = { name: 'x', image: '', shopName: 'y', history: [], low: 1, high: 2 };
    await env.DB.prepare(
      "INSERT INTO games (day, rounds) VALUES (CAST(unixepoch('now', '+330 minutes') / 86400 AS INT), ?)",
    )
      .bind(JSON.stringify([round, round, round, round, round]))
      .run();
    expect((await who.ask<{ rounds: [] }>('/daily')).data.rounds).toHaveLength(5);
  });
  it('never include who asked', async () => {
    listing('63-2002', { name: 'Test Lamp', price: 500 });
    const who = visitor();
    await who.ask('/products/63-2002');
    await who.ask('/list/63-2002', { method: 'PUT', body: { target: 400 } });
    const response = await SELF.fetch('https://prawl.test/api/products/63-2002', { headers: { cookie: who.cookie } });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(Object.keys(await response.json<object>()).sort()).toEqual(['product', 'stale', 'verdict']);
  });
});

describe('a shared product link', () => {
  it('has a title people can read', async () => {
    listing('63-2003', { name: 'Test Kettle 1.5 L, Steel, Fast Boil, Auto Shut Off, Two Year Warranty', price: 900 });
    await visitor().ask('/products/63-2003');
    const html = await (await SELF.fetch('https://prawl.test/p/63-2003')).text();
    expect(html).toContain('<title>Test Kettle 1.5 L | Price-Prawl</title>');
    expect(html).toContain('content="Buy it. Test Kettle 1.5 L"');
    expect(html).toContain('₹900 at Amazon.');
  });
  it('still opens when the product is new to us', async () => {
    const response = await SELF.fetch('https://prawl.test/p/63-9999');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('/api/products/63-9999');
  });
});
