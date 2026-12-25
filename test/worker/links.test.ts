import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { shopForHost } from '../../src/shared/shops';
import type { Problem } from '../../src/shared/types';
import { linkIn, ownId, wordsIn } from '../../src/worker/find';
import { plainLink } from '../../src/worker/link';
import { publish, Visitor } from './world';

const ask = (q: string) =>
  new Visitor((url, init) => SELF.fetch(url, init)).ask<Problem & { key?: string }>(`/find?q=${encodeURIComponent(q)}`);

describe('finding the link in a message', () => {
  it.each([
    ['https://www.amazon.in/dp/B0ABCDEFGH', 'www.amazon.in'],
    ['Check out this deal! https://www.flipkart.com/x/p/itm1?pid=ABC. Wow', 'www.flipkart.com'],
    ['amazon.in/dp/B0ABCDEFGH', 'amazon.in'],
    ['Buy it (http://www.myntra.com/123456/buy)', 'www.myntra.com'],
  ])('%s', (text, host) => expect(linkIn(text)?.hostname).toBe(host));

  it.each([
    'iphone 16',
    '',
    'hello.',
    'https://',
    'http://127.0.0.1/admin',
    'https://user:pass@amazon.in/dp/B0ABCDEFGH',
    'javascript:alert(1)',
  ])('finds none in "%s"', (text) => expect(linkIn(text)).toBeNull());
});

describe('reading a link', () => {
  it('drops tracking and keeps what picks the product', () => {
    expect(plainLink(new URL('https://www.flipkart.com/a/p/itm1/?pid=ABC&utm_source=x&affid=y'))).toBe(
      'flipkart.com/a/p/itm1?pid=ABC',
    );
  });
  it.each([
    ['https://www.amazon.in/Some-Name/dp/b0abcdefgh/ref=sr_1?th=1', 'B0ABCDEFGH'],
    ['https://www.amazon.in/gp/aw/d/B0ABCDEFGH', 'B0ABCDEFGH'],
    ['https://www.flipkart.com/a/p/itm1?pid=mobabc123', 'MOBABC123'],
    ['https://www.myntra.com/tshirts/brand/name/1234567/buy', '1234567'],
  ])('finds the product number in %s', (link, id) => {
    const url = new URL(link);
    expect(ownId(shopForHost(url.hostname)!, url)).toBe(id);
  });
  it('finds words to search with', () => {
    expect(wordsIn(new URL('https://www.croma.com/apple-iphone-16-128gb-black/p/309694'))).toBe(
      'apple iphone 16 128gb black',
    );
  });
});

describe('links that go nowhere', () => {
  it('are refused in plain words', async () => {
    expect((await ask('just words')).data.code).toBe('not-a-link');
    expect((await ask('https://unknown-shop.example/thing')).data).toMatchObject({
      code: 'unknown-shop',
      shop: 'unknown-shop.example',
    });
    expect((await ask('https://www.amazon.in/gp/cart')).data.code).toBe('not-a-product');
  });
  it('get as far as the forwarding goes', async () => {
    publish(
      'https://amzn.in/d/abc',
      () => new Response(null, { status: 301, headers: { location: 'https://www.amazon.in/gp/cart' } }),
    );
    expect((await ask('https://amzn.in/d/abc')).data).toMatchObject({ code: 'not-a-product', shop: 'Amazon' });
    expect((await ask('https://amzn.in/d/broken')).data.code).toBe('not-found');
  });
});
