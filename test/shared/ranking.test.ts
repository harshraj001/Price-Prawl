import { describe, expect, it } from 'vitest';
import { bestFirst, betterWords, limitOf } from '../../src/shared/ranking';

const order = (q: string, ...names: string[]) =>
  bestFirst(
    q,
    names.map((name) => ({ name, price: 1000 })),
  ).map(({ name }) => name);

describe('the best results come first', () => {
  it('puts a product before the things made for it', () => {
    expect(
      order(
        'kindle',
        'SwooK Magnetic Flip Cover Case for Old Amazon Kindle Paperwhite',
        '(Blossom) Kindle Paperwhite case. Premium SmartShell',
        'SwooK Classic Printed Magnetic for 6.8" Kindle Paperwhite',
        'Ink Tank for Brother DCP-T220',
        'All-new Amazon Kindle Paperwhite (16 GB)',
      ),
    ).toEqual([
      'All-new Amazon Kindle Paperwhite (16 GB)',
      'SwooK Magnetic Flip Cover Case for Old Amazon Kindle Paperwhite',
      '(Blossom) Kindle Paperwhite case. Premium SmartShell',
      'SwooK Classic Printed Magnetic for 6.8" Kindle Paperwhite',
      'Ink Tank for Brother DCP-T220',
    ]);
  });
  it('notices what only mentions it', () => {
    const phone = 'Apple iPhone 15 Pro Max (Black Titanium, 256 GB)';
    expect(
      order(
        'iphone 15',
        'Ambrane 2 in 1 Type C to 3.5mm AUX, for iPhone 15',
        '20W iPhone Compatible Charging, 15W',
        phone,
      )[0],
    ).toBe(phone);
    const bulb = 'Wipro Alexa Compatible Smart Bulb';
    expect(order('smart bulb', bulb, 'Smart Bulb Holder')[0]).toBe(bulb);
  });
  it("isn't fooled by what comes in the box", () => {
    const names = [
      'Apple AirPods Pro (2nd generation) with MagSafe Charging Case',
      'Apple iPhone 16 128 GB: 5G Mobile Phone with Camera Control and a Big Boost in Battery Life. Works with AirPods',
      'Samsung Galaxy Watch FE (Black Strap, Small)',
      'Apple AirPods Pro 3 Bluetooth Headset',
    ];
    expect(order('apple', ...names)).toEqual([names[0], names[1], names[3], names[2]]);
  });
  it('leaves accessories where they are for someone who asked for one', () => {
    const names = ['Spigen Case for iPhone 16', 'Back Cover for iPhone 16'];
    expect(order('iphone 16 case', ...names, 'Apple iPhone 16')[0]).toBe(names[0]);
    expect(order('iphone 16 cover', ...names)[0]).toBe(names[1]);
    const pods = 'Apple AirPods 5 with Wireless Charging Case',
      shell = 'Silicone Case Cover for AirPods 5';
    expect(order('airpods case', pods, shell)[0]).toBe(shell);
    expect(order('airpods', shell, pods)[0]).toBe(pods);
  });
  it('knows that a console is not a game', () => {
    expect(
      order(
        'ps5',
        'Call of Duty: Black Ops 7 PS5',
        'Sony PlayStation 5 Digital Gaming Console',
        'PS5 Dust Plug Set',
      )[0],
    ).toBe('Sony PlayStation 5 Digital Gaming Console');
    // With a game in the search, the game is what they want
    expect(order('ps5 spiderman', 'SONY PS5 Console', 'Sony Ps5 Spiderman 2 Standard')[0]).toBe(
      'Sony Ps5 Spiderman 2 Standard',
    );
  });
  it('takes numbers exactly', () => {
    expect(order('iphone 16', 'Apple iPhone 16e', 'Apple iPhone 15', 'Apple iPhone 16 (Black)')[0]).toBe(
      'Apple iPhone 16 (Black)',
    );
  });
  it('shows the model itself before its bigger brothers', () => {
    const names = ['Samsung Galaxy S24 Ultra 5G', 'Samsung Galaxy S24 FE 5G', 'Samsung S24 5G AI Smartphone'];
    expect(order('samsung s24', ...names)).toEqual([names[2], names[0], names[1]]);
    expect(order('s24 ultra', ...names)[0]).toBe(names[0]);
  });
  it('reads words that are written together, or apart', () => {
    expect(order('airtag', 'Smart Tracker', 'Apple Air Tag 4 Pack')[0]).toBe('Apple Air Tag 4 Pack');
    expect(order('t shirt', 'Men Regular Fit Shirt', 'Allen Solly Polo T‑Shirt')[0]).toBe('Allen Solly Polo T‑Shirt');
    expect(order('washing machine 7 kg', 'LG 8 Kg Washing Machine', 'LG 7Kg Washing Machine')[0]).toBe(
      'LG 7Kg Washing Machine',
    );
  });
  it('reads sizes in inches', () => {
    const names = ['LG 80 cm (32 inches) Smart TV', 'Samsung 108 cm (43 inches) Smart TV', 'Sony 43" LED TV'];
    expect(order('43 inch tv', ...names)).toEqual([names[1], names[2], names[0]]);
  });
  it("keeps the source's order when the names say nothing", () => {
    const names = ['Milton 1 L', 'Cello Venice', 'Borosil Hydra'];
    expect(order('बोतल', ...names)).toEqual(names);
    expect(order('for the', ...names)).toEqual(names);
  });
});
describe('a price limit', () => {
  it('is understood however people write it', () => {
    expect(limitOf('earbuds under 2000')).toBe(2000);
    expect(limitOf('phone below ₹15,000')).toBe(15000);
    expect(limitOf('laptop upto rs. 50k')).toBe(50000);
    expect(limitOf('under armour shoes')).toBeNull();
    expect(limitOf('iphone 16')).toBeNull();
  });
  it('leaves out what costs more', () => {
    const hits = [
      { name: 'Nothing Phone (4a)', price: 48999 },
      { name: 'Samsung Galaxy F07 Smartphone', price: 12999 },
    ];
    expect(bestFirst('phone under 15000', hits)).toEqual([hits[1]]);
  });
});
describe('better words for the source', () => {
  it('adds the maker of a famous name, once', () => {
    expect(betterWords('airpods pro')).toBe('apple airpods pro');
    expect(betterWords('Apple AirPods')).toBe('Apple AirPods');
    expect(betterWords('fridge 200 l')).toBe('refrigerator 200 l');
    expect(betterWords('iphone 16')).toBe('iphone 16');
    expect(betterWords('airpods case')).toBe('airpods case');
    expect(betterWords('Cooler')).toBe('room air cooler');
    expect(betterWords('cooler master fan')).toBe('cooler master fan');
  });
});
