import { describe, expect, it } from 'vitest';
import { plainLink } from '../../src/worker/find';
import { fromBlocks, fromMeta, readFeed, readPage } from '../../src/worker/sources/shop';
import { asked, publish } from './world';

const SHOP = { id: 'web', name: 'Shop' },
  FEED = 'https://shop.example/products/shirt.js',
  PAGE = 'https://shop.example/p/shirt';
const size = (id: number, title: string, price: number, available: boolean) => ({
  id,
  title,
  price,
  available,
  compare_at_price: 200_000,
});
const shirt = {
  title: 'Shirt',
  price: 50_000,
  vendor: 'Maker',
  available: true,
  featured_image: '//cdn.example/a.jpg',
  images: ['//cdn.example/a.jpg'],
  variants: [size(1, 'S', 50_000, false), size(2, 'M', 90_000, true), size(3, 'L', 80_000, true)],
};
const feed = (data: unknown) => publish(FEED, () => Response.json(data));
const read = (query = '') => readFeed('web-0123456789ab', SHOP, `https://shop.example/products/shirt${query}`);

describe('a shop that publishes its products', () => {
  it('costs what the cheapest size you can really buy costs', async () => {
    feed(shirt);
    expect(await read()).toMatchObject({ name: 'Shirt', price: 800, mrp: 2000, inStock: true, brand: 'Maker' });
  });
  it('keeps to the size in the link, even when that is sold out', async () => {
    feed(shirt);
    expect(await read('?variant=1')).toMatchObject({ name: 'Shirt, S', price: 500, inStock: false });
  });
  it('is sold out when every size is', async () => {
    feed({ ...shirt, available: false, variants: shirt.variants.map((v) => ({ ...v, available: false })) });
    expect(await read()).toMatchObject({ price: 500, inStock: false });
  });
  it("can't fill our database with one product", async () => {
    feed({ ...shirt, title: 'x'.repeat(9000), vendor: 'y'.repeat(9000), featured_image: `/${'z'.repeat(9000)}` });
    expect(JSON.stringify(await read()).length).toBeLessThan(2000);
  });
  it('is cut off when it never stops talking', async () => {
    feed({ ...shirt, more: 'x'.repeat(2_000_000) });
    await expect(read()).rejects.toMatchObject({ status: 503 });
  });
});

describe('a shop that describes a product on its page', () => {
  const data = (offers: object) => [JSON.stringify({ '@type': 'Product', name: 'Lamp', offers })];
  it('tells the crossed-out price from the one you pay', () => {
    const list = { priceType: 'https://schema.org/ListPrice', price: 1500 };
    expect(fromBlocks(data({ price: 999, priceCurrency: 'INR', priceSpecification: list }))).toMatchObject({
      price: 999,
      mrp: 1500,
    });
    const paid = { price: 999, priceCurrency: 'INR' };
    expect(fromBlocks(data({ priceSpecification: [list, paid] }))).toMatchObject({ price: 999, currency: 'INR' });
    // The dearest size isn't a crossed-out price
    expect(fromBlocks(data({ lowPrice: 999, highPrice: 4000 }))).toMatchObject({ price: 999, mrp: 0 });
  });
  it('notices when something is sold out', () => {
    expect(fromBlocks(data({ price: 1, availability: 'https://schema.org/OutOfStock' }))!.inStock).toBe(false);
    const meta = { 'product:price:amount': '999' };
    expect(fromMeta(meta)!.inStock).toBe(true);
    expect(fromMeta({ ...meta, 'product:availability': 'out of stock' })!.inStock).toBe(false);
  });
  it('is read even when the page goes on forever', async () => {
    const top = `<html><head><script type="application/ld+json">${data({ price: 999, priceCurrency: 'INR' })[0]}</script></head><body>`;
    publish(PAGE, () => new Response(top + '<p>more</p>'.repeat(600_000)));
    expect(await readPage('web-0123456789ab', SHOP, PAGE)).toMatchObject({ name: 'Lamp', price: 999 });
    expect(asked).toEqual([PAGE]);
  });
});

describe('links', () => {
  it('keep what picks a pack or a colour, and drop the rest', () => {
    const plain = (url: string) => plainLink(new URL(url));
    expect(plain('https://www.healthkart.com/sv/protein/SP-1?navKey=VRNT-2&utm_source=x')).toBe(
      'healthkart.com/sv/protein/SP-1?navKey=VRNT-2',
    );
    expect(plain('https://www.samsung.com/in/buy/?modelCode=SM-1&cid=9')).toBe('samsung.com/in/buy?modelCode=SM-1');
  });
});
