import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { linkIn } from '../../src/shared/links';
import { shopForHost } from '../../src/shared/shops';
import type { Problem } from '../../src/shared/types';
import { ownId, wordsIn } from '../../src/worker/find';
import { plainLink } from '../../src/worker/link';
import { asked, publish, Visitor } from './world';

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
    'https://localhost./products/lamp',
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
  it.each([
    ['https://www.flipkart.com/search?q=iphone+15', 'iphone 15'],
    ['https://www.amazon.in/s?k=tv&ref=nb_sb_noss', 'tv'],
    ['https://www.myntra.com/men-tshirts', 'men tshirts'],
    ['https://www.amazon.in/gp/cart', ''],
    ['https://www.flipkart.com/search', ''],
  ])('offers what someone was looking for at %s', async (link, words) => {
    const { data } = await ask(link);
    expect(data).toMatchObject({ code: 'not-a-product', words });
    expect(data.error).toMatch(/not to a product\. Open the product and copy its link\.$/);
  });
  it('leave out words that only belong to the address', async () => {
    expect((await ask('https://video.example/watch?v=abc')).data).toMatchObject({ code: 'unknown-shop', words: '' });
    expect((await ask('https://lamps.example/thing/some-nice-lamp')).data.words).toBe('some nice lamp');
  });
  it.each(['amazon.in', 'www.amazon.in/', 'https://www.amazon.in/?tag=x'])('know the front page: %s', async (text) => {
    expect((await ask(text)).data).toMatchObject({
      code: 'not-a-product',
      error: "That's the front page of Amazon. Open the product and copy its link.",
    });
  });
  it('still look for a product whose number is missing', async () => {
    expect((await ask('https://www.flipkart.com/sony-wh-ch720n/p/itm123')).data.code).not.toBe('not-a-product');
  });
  it('lead back to our own pages', async () => {
    expect((await ask('Look: https://prawl.test/p/63-82304931')).data).toEqual({ key: '63-82304931' });
    expect((await ask('https://prawl.test/deals')).data.code).toBe('not-a-product');
    expect((await ask('https://prawl.test/p/nonsense')).data.code).toBe('not-a-product');
  });
  it('get as far as the forwarding goes', async () => {
    publish(
      'https://amzn.in/d/abc',
      () => new Response(null, { status: 301, headers: { location: 'https://www.amazon.in/gp/cart' } }),
    );
    expect((await ask('https://amzn.in/d/abc')).data).toMatchObject({ code: 'not-a-product', shop: 'Amazon' });
    expect((await ask('https://amzn.in/d/broken')).data.code).toBe('not-found');
  });
  it.each(['127.0.0.1', '2130706433', '169.254.169.254', 'localhost', 'localhost.', '[::1]'])(
    'are not a way around the rules for a pasted one: %s',
    async (host) => {
      const short = `https://bit.ly/${host.replace(/\W/g, '-')}`,
        before = asked.length;
      publish(short, () => new Response(null, { status: 301, headers: { location: `https://${host}/products/lamp` } }));
      expect((await ask(short)).data.code).toBe('not-found');
      expect(asked.slice(before)).toEqual([short]);
    },
  );
});
