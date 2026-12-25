import { env, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { today } from '../../src/shared/days';
import type { Product } from '../../src/shared/types';
import type { Bindings } from '../../src/worker/env';
import { getProduct } from '../../src/worker/products';
import { listing, Visitor } from './world';

const open = async (path: string) => {
  const response = await SELF.fetch(`https://prawl.test${path}`);
  return { status: response.status, headers: response.headers, html: await response.text() };
};

/** The file is the home page, and none of what it says may show anywhere else. */
const onlyHeader = (html: string) => {
  expect(html).toContain('<header class="bar">');
  expect(html).toContain('<div class="field blank"></div>');
  expect(html).not.toContain('<h1>');
};

describe('every page', () => {
  it('is packed by us, because Cloudflare is asked to leave it alone', async () => {
    for (const path of ['/', '/deals', '/p/63-2003']) {
      const ask = (encoding: string) =>
          SELF.fetch(`https://prawl.test${path}`, { headers: { 'accept-encoding': encoding } }),
        plain = await ask('identity'),
        small = await ask('gzip, br');
      expect(plain.headers.get('cache-control')).toContain('no-transform');
      expect(plain.headers.get('content-encoding')).toBeNull();
      expect(small.headers.get('content-encoding')).toBe('gzip');
      expect(await small.text()).toBe(await plain.text());
    }
  });
});

describe('a shared product link', () => {
  it('has a title people can read', async () => {
    listing('63-2003', { name: 'Test Kettle 1.5 L, Steel, Fast Boil, Auto Shut Off, Two Year Warranty', price: 900 });
    await new Visitor((url, init) => SELF.fetch(url, init)).ask('/products/63-2003');
    const { html } = await open('/p/63-2003');
    expect(html).toContain('<title>Test Kettle 1.5 L | PricePrawl</title>');
    expect(html).toContain('content="Buy it. Test Kettle 1.5 L"');
    expect(html).toContain('₹900 at Amazon.');
  });
  it('shows the picture of its answer, large', async () => {
    const now = today();
    listing('63-2004', { name: 'Test Toaster', price: 900 });
    listing('63-2005', {
      name: 'Test Mixer',
      price: 900,
      history: [
        [now - 99, now - 50, 600],
        [now - 49, now, 900],
      ],
    });
    listing('63-2006', { name: 'Test Lamp', price: 900, history: [[now - 5, now, 900]] });
    for (const [key, answer, alt] of [
      ['63-2004', 'buy', 'Buy it.'],
      ['63-2005', 'wait', 'Wait.'],
      ['63-2006', 'unsure', "Can't say yet."],
    ] as const) {
      await new Visitor((url, init) => SELF.fetch(url, init)).ask(`/products/${key}`);
      const { html } = await open(`/p/${key}`);
      expect(html).toContain(`property="og:image" content="https://prawl.test/art/share-${answer}.jpg"`);
      expect(html).toContain(`property="og:image:alt" content="${alt} A `);
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
      expect(html).toContain('property="og:image:width" content="1200"');
    }
  });
  it('says what the page says about a shop without a history, from the prices we wrote down', async () => {
    const key = 'boat-0123456789ab',
      now = today(),
      product: Product = {
        key,
        name: 'Test Earbuds',
        shop: 'boat',
        shopName: 'boAt',
        url: 'https://www.boat-lifestyle.com/products/test',
        image: 'https://images.example/p.jpg',
        images: [],
        price: 900,
        mrp: null,
        inStock: true,
        rating: null,
        ratings: null,
        brand: null,
        history: [],
        coupons: [],
        festivals: [],
        offers: [],
        source: 'shop',
        checkedAt: Date.now(),
      };
    await env.DB.batch([
      env.DB.prepare('INSERT INTO products (key, url, data, price, checked_at) VALUES (?, ?, ?, ?, ?)').bind(
        key,
        product.url,
        JSON.stringify(product),
        900,
        product.checkedAt,
      ),
      ...Array.from({ length: 40 }, (_, i) =>
        env.DB.prepare('INSERT INTO prices (key, day, price) VALUES (?, ?, ?)').bind(key, now - i, i < 10 ? 900 : 700),
      ),
    ]);
    const { verdict } = await getProduct(env as unknown as Bindings, key),
      { html } = await open(`/p/${key}`);
    expect(verdict.answer).toBe('wait');
    expect(html).toContain('content="Wait. Test Earbuds"');
    expect(html).toContain('art/share-wait.jpg');
    expect(html).toContain('Lowest in 40 known days: ₹700. Usually ₹700.'); // and not "in six months"
  });
  it('still opens when the product is new to us', async () => {
    const { status, html } = await open('/p/63-9999');
    expect(status).toBe(200);
    onlyHeader(html); // the page asks for the product itself
  });
  it("can't smuggle anything into the page", async () => {
    const { status, html } = await open('/p/63-1"><b>x');
    expect(status).toBe(404);
    expect(html).not.toContain('<b>x');
  });
});

describe('the other pages', () => {
  it('have their own words, and only the header of the home page', async () => {
    const { status, html } = await open('/deals');
    expect(status).toBe(200);
    expect(html).toContain('<title>Cheaper than usual today | PricePrawl</title>');
    onlyHeader(html);
  });
  it('live at one address, without a slash at the end', async () => {
    const go = async (path: string) => {
      const { status, headers } = await SELF.fetch(`https://prawl.test${path}`, { redirect: 'manual' });
      return [status, headers.get('location')];
    };
    expect(await go('/deals/')).toEqual([301, '/deals']);
    expect(await go('/p/63-2003/')).toEqual([301, '/p/63-2003']);
    expect(await go('/find/?q=kettle')).toEqual([301, '/find?q=kettle']);
    expect(await go('//elsewhere.example/')).toEqual([404, null]); // never sends anyone to another site
  });
  it('say so when there is nothing', async () => {
    const { status, html } = await open('/nonsense');
    expect(status).toBe(404);
    onlyHeader(html);
  });
  it('never answer a missing script with a page', async () => {
    const { status, headers } = await open('/assets/index-gone.js');
    expect(status).toBe(404);
    expect(headers.get('content-type')).toContain('text/plain');
    expect(headers.get('cache-control')).toBe('no-store');
  });
});
