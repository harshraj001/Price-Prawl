import { describe, expect, it } from 'vitest';
import { shopByName, SHOPS } from '../../src/shared/shops';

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
