import { describe, expect, it } from 'vitest';
import { searchShops, shopByName, SHOPS } from '../../src/shared/shops';

it('has a logo for every shop, and no spare ones', () => {
  const files = Object.keys(import.meta.glob('../../public/logos/*')).map((path) =>
    path.split('/').pop()!.replace('.webp', ''),
  );
  expect(files.sort()).toEqual(SHOPS.map((shop) => shop.id).sort());
});
it('knows what every shop sells', () => {
  expect(SHOPS.filter((shop) => !shop.kind)).toEqual([]);
});
describe('finding a shop by the name on an offer', () => {
  it.each([
    ['Tata CLiQ', 'tata-cliq'],
    ['tatacliq', 'tata-cliq'],
    ['reliance digital', 'reliance-digital'],
    ['VIJAY SALES', 'vijay-sales'],
    ["Levi's", 'levis'],
    ['amazon', 'amazon'],
  ])('%s', (name, id) => expect(shopByName(name)?.id).toBe(id));
  it('leaves a stranger a stranger', () => {
    expect(shopByName('Bank of electronics')).toBeNull();
    expect(shopByName('')).toBeNull();
  });
});
describe('searching the shops page', () => {
  it.each([
    ['levis', 'levis'],
    ['Jack and Jones', 'jack-and-jones'],
    ['jack & jones', 'jack-and-jones'],
    ['big basket', 'bigbasket'],
    ['bo at', 'boat'],
    ['amazon', 'amazon'],
    ['AMAZON.IN', 'amazon'],
    ['www.flipkart.com', 'flipkart'],
    ['https://dl.flipkart.com/s/abc', 'flipkart'],
    ['https://amzn.in/d/abc', 'amazon'],
    ['amzn.in/d/abc', 'amazon'],
    ['Look at this: https://amzn.in/d/abc?x=1 nice', 'amazon'],
    ['https://luxe.ajio.com/p/1', 'ajio-lux'],
  ])('%s is a shop we know', (text, id) => expect(searchShops(text).exact?.id).toBe(id));
  it.each([
    ['flipcart', 'flipkart'],
    ['flipc', 'flipkart'],
    ['filpkart', 'flipkart'],
    ['mintra', 'myntra'],
    ['amazn', 'amazon'],
    ['amazon.com', 'amazon'],
    ['amazon india', 'amazon'],
  ])('%s is nearly one', (text, id) => {
    const { shops, exact, guess } = searchShops(text);
    expect(shops).toEqual([]);
    expect(exact).toBeNull();
    expect(guess?.id).toBe(id);
  });
  it.each(['gucci', 'walmart', 'qq', '???', '\u0905\u092e\u0947\u091c\u093c\u0928', 'https://example.com/a'])(
    '%s is a stranger',
    (text) => expect(searchShops(text)).toEqual({ shops: [], exact: null, guess: null }),
  );
  it('shows all of them until something is typed', () => {
    expect(searchShops('  ').shops).toBe(SHOPS);
  });
  it('keeps the others in view when one name is part of several', () => {
    expect(searchShops('ajio').shops.length).toBeGreaterThan(1);
  });
});
