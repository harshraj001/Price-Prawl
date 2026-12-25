import { SELF, env } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import type { Problem, ProductView } from '../../src/shared/types';
import type { Bindings } from '../../src/worker/env';
import { digest } from '../../src/worker/secrets';
import { checkTracked } from '../../src/worker/watching';
import { asked, publish, Visitor } from './world';

vi.setConfig({ testTimeout: 15_000 }); // signing in loads a large library

const visitor = () => new Visitor((url, init) => SELF.fetch(url, init));
const find = (q: string, who = visitor()) =>
  who.ask<Partial<Problem> & { key?: string }>(`/find?q=${encodeURIComponent(q)}`);
/** A shop that publishes its products. */
const shop = (origin: string, handle: string, price = 99_900) =>
  publish(`${origin}/products/${handle}.js`, () =>
    Response.json({ title: `boAt ${handle}`, available: true, variants: [{ id: 7, price, available: true }] }),
  );

describe('one product at many addresses', () => {
  it.each([
    ['a shop we know', 'https://www.boat-lifestyle.com', 'boat'],
    ['a shop we have never heard of', 'https://www.nice-lamps.example', 'web'],
  ])('has one key at %s', async (_, origin, id) => {
    shop(origin, 'rockerz-450');
    publish(`${origin}/meta.json`, () => Response.json({ currency: 'INR' }));
    const keys = new Set<string | undefined>();
    for (const path of [
      '/products/rockerz-450',
      '/collections/best-sellers/products/rockerz-450?utm_source=x',
      '/en-in/products/rockerz-450/',
      '/products/Rockerz-450',
      '/products/rockerz-450.js',
      '/products/rockerz-450?sku=1&id=5',
    ])
      keys.add((await find(origin + path)).data.key);
    expect([...keys]).toEqual([expect.stringMatching(new RegExp(`^${id}-[0-9a-f]{12}$`))]);
    expect((await find(`${origin}/products/rockerz-450?variant=7`)).data.key).not.toBe([...keys][0]); // a size has its own price
  });
  it('still opens under the key it had before, and is still checked', async () => {
    const origin = 'https://boat-lifestyle.com',
      url = `${origin}/collections/all/products/rockerz-450`,
      key = `boat-${(await digest('boat-lifestyle.com/collections/all/products/rockerz-450')).slice(0, 12)}`,
      who = visitor();
    shop(origin, 'rockerz-450');
    const old = { key, name: 'boAt Rockerz 450', shop: 'boat', shopName: 'boAt', url, image: '', images: [], price: 999, mrp: null, inStock: true, history: [], offers: [], festivals: [], coupons: [], checkedAt: 1, source: 'shop' }; // prettier-ignore
    await env.DB.prepare('INSERT INTO products (key, url, data, price, checked_at) VALUES (?, ?, ?, 999, 1)')
      .bind(key, url, JSON.stringify(old))
      .run();
    expect((await who.ask<ProductView>(`/products/${key}`)).data).toMatchObject({
      stale: false,
      product: { price: 999 },
    });
    await who.ask(`/list/${key}`, { method: 'PUT', body: { target: 900 } });
    shop(origin, 'rockerz-450', 85_000);
    expect(await checkTracked(env as unknown as Bindings, 1)).toMatchObject({ checked: 1, caught: 1 });
    // The same link still leads there, until someone has opened the product under its new key
    expect((await find(url, who)).data.key).toBe(key);
    const now = (await find(`${origin}/products/rockerz-450`)).data.key!;
    expect(now).not.toBe(key);
    await visitor().ask(`/products/${now}?url=${encodeURIComponent(`${origin}/products/rockerz-450`)}`);
    expect((await find(url, who)).data.key).toBe(now);
  });
});

describe('a short link', () => {
  it.each(['https://[bad', 'https://ads.example/?url=https://[bad'])(
    'to %s is no reason to break',
    async (location) => {
      publish('https://bit.ly/abc', () => new Response(null, { status: 302, headers: { location } }));
      expect(await find('https://bit.ly/abc')).toMatchObject({ status: 404, data: { code: 'not-found' } });
      expect(asked).toEqual(['https://bit.ly/abc']);
    },
  );
  it('is unwrapped', async () => {
    const real = 'https://boat-lifestyle.com/products/rockerz-450';
    shop('https://boat-lifestyle.com', 'rockerz-450');
    publish('https://bit.ly/abc', () => new Response(null, { status: 302, headers: { location: `https://ads.example/?url=${encodeURIComponent(real)}` } })); // prettier-ignore
    expect((await find('https://bit.ly/abc')).data.key).toBe((await find(real)).data.key);
  });
});

it('answers a sign-in with parts missing in plain words', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {}),
    who = visitor(),
    { challenge } = (await who.ask<{ challenge: string }>('/sign-in/options', { method: 'POST' })).data,
    response = { clientDataJSON: btoa(JSON.stringify({ challenge })), signature: 'x' };
  expect((await who.ask('/sign-in', { method: 'POST', body: { response } })).status).toBe(400);
  expect((await who.ask('/sign-in', { method: 'POST', body: { id: 5, response } })).status).toBe(400);
  expect(errors).not.toHaveBeenCalled();
});

describe('plain http', () => {
  const visit = (path: string, scheme?: string) =>
    SELF.fetch(`https://prawl.test${path}`, {
      redirect: 'manual',
      headers: scheme ? { 'cf-visitor': JSON.stringify({ scheme }) } : {},
    });
  it.each(['/', '/deals?at=brands', '/shops', '/p/63-1', '/api/me', '/nonsense'])(
    'is sent on from %s',
    async (path) => {
      const answer = await visit(path, 'http');
      expect(answer.status).toBe(301);
      expect(answer.headers.get('location')).toBe(`https://prawl.test${path}`);
    },
  );
  it('is only what Cloudflare says it is', async () => {
    expect((await visit('/deals', 'https')).status).toBe(200);
    expect((await visit('/deals')).status).toBe(200);
  });
});
