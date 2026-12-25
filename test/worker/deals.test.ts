import { describe, expect, it } from 'vitest';
import { pickDeals } from '../../src/worker/deals';
import type { RawDeal } from '../../src/worker/sources/buyhatke';

const deal = (name: string, off: number, price = 1000): RawDeal => ({
  key: `63-${name.length}`,
  name,
  image: '',
  price,
  shop: 'amazon',
  shopName: 'Amazon',
  usual: 2000,
  off,
  group: 'Others',
});
const names = (...deals: RawDeal[]) => pickDeals(deals).map(({ name }) => name);

describe('the deals', () => {
  it('puts the biggest drop first, and leaves out ones too small or too good to be true', () => {
    expect(
      names(
        deal('Air fryer, 2 L', 12),
        deal('Washing machine', 30),
        deal('Small drop here', 7),
        deal('Unbelievable drop', 92),
      ),
    ).toEqual(['Washing machine', 'Air fryer, 2 L']);
  });
  it('lists the same thing once, whatever its colour', () => {
    expect(
      names(deal('Revoltt Smartwatch (Beige Strap)', 30), deal('Revoltt Smartwatch (Blue Strap)', 29)),
    ).toHaveLength(1);
    expect(
      names(deal('Galaxy S25 5G (Mint, 256 GB)', 30, 900), deal('Galaxy S25 5G (Mint, 128 GB)', 29, 800)),
    ).toHaveLength(2);
  });
  it('leaves out what nobody could recognise, second-hand things and accessories', () => {
    expect(
      names(deal('Tech IT', 30), deal('Latitude 5420 (Refab)', 30), deal('Nano Glass for JBL Earbuds', 30)),
    ).toEqual([]);
  });
});
