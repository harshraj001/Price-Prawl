import { describe, expect, it } from 'vitest';
import { shortName } from '../../src/shared/names';
import { isUsed, sameProduct } from '../../src/shared/same';

describe('short names', () => {
  it.each([
    ['Apple iPhone 16 128 GB: 5G Mobile Phone with Camera Control', 'Apple iPhone 16 128 GB'],
    [
      'Apple AirPods Pro (2nd generation) with MagSafe Case (USB-C) Bluetooth (White, True Wireless)',
      'Apple AirPods Pro (2nd generation) with MagSafe Case',
    ],
    ['OnePlus 13R 5g (Astral Trail, 256 GB) (12 GB RAM)', 'OnePlus 13R 5g'],
    ['Havells Prisma 750 W 3 Jar Mixer Grinder| 3 Speed With Pulse', 'Havells Prisma 750 W 3 Jar Mixer Grinder'],
    ['Something (never closed', 'Something'],
  ])('%s', (long, short) => expect(shortName(long)).toBe(short));

  it('never cuts a word in half', () => {
    expect(shortName('Boldfit Yoga Mats For Women And Men Exercise', 24)).toBe('Boldfit Yoga Mats For…');
  });
});

describe('telling products apart', () => {
  it.each([
    ['Apple iPhone 16 128 GB Black', 'Apple iPhone 16 (Black, 128 GB)'],
    ['Sony WH-1000XM5 Wireless Headphones', 'SONY WH 1000 XM5 Bluetooth Wireless Headphones'],
    ['Samsung Galaxy S24 FE 5G 8GB RAM 256GB', 'Samsung Galaxy S24 FE 5G (Graphite, 256 GB)'],
    ['OnePlus 13R 5G (12GB RAM, 256GB)', 'OnePlus 13R (256 GB) (12 GB RAM)'],
    ['LG 1.5 Ton 5 Star Split AC', 'LG 1.5 Ton 5-Star Inverter Split AC'],
    ['Sony WH-1000XM5 Wireless Headphones', 'Sony WH-1000XM5 Wireless ANC Headphones'],
  ])('%s is %s', (one, two) => expect(sameProduct(one, two)).toBe(true));

  it.each([
    ['Apple iPhone 16 128 GB', 'Apple iPhone 16 Plus 128 GB'],
    ['Apple iPhone 16 128 GB', 'Apple iPhone 16e 128 GB'],
    ['Apple iPhone 16 128 GB', 'Apple iPhone 16 256 GB'],
    ['Apple iPhone 16 128 GB', 'Spigen Case Cover for Apple iPhone 16'],
    ['Tata Sampann Toor Dal 1 kg', 'Tata Sampann Toor Dal 500 g'],
    ['Dove Shampoo 340 ml', 'Dove Shampoo 340 ml Pack of 2'],
    ['LG 1.5 Ton 5 Star Split AC', 'LG 1.5 Ton 3 Star Split AC'],
    ['HP 15s Laptop i5 16GB 512GB SSD', 'HP 15s Laptop i3 8GB 512GB SSD'],
    ['HP 15s Laptop i5 16GB 512GB SSD', 'HP 15s Laptop i5 8GB 512GB SSD'],
    ['Lenovo IdeaPad Slim 5 Intel Core i7 13th Gen', 'Lenovo IdeaPad Slim 5 Intel Core i5 12th Gen'],
    ['Bosch 8 kg Front Load Washing Machine', 'Bosch 8 kg Top Load Washing Machine'],
    ['boAt Airdopes 141 Bluetooth Earbuds', 'boAt Airdopes 141 ANC Bluetooth Earbuds'],
    ['Redmi Note 13 5G 128GB', 'Redmi Note 13 4G 128GB'],
    ['Apple iPad 10th Gen 64GB Wi-Fi', 'Apple iPad 9th Gen 64GB Wi-Fi'],
  ])('%s is not %s', (one, two) => {
    expect(sameProduct(one, two)).toBe(false);
    expect(sameProduct(two, one)).toBe(false);
  });

  it('spots second-hand listings', () => {
    expect(isUsed('Apple iPhone 13 (Refurbished)')).toBe(true);
    expect(isUsed('https://shop.example/open-box-tv')).toBe(true);
    expect(isUsed('Focused Light Lamp')).toBe(false);
  });
});
