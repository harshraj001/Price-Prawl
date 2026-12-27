import { describe, expect, it } from 'vitest';
import { cleanName, detailIn, isClear, shortName } from '../../src/shared/names';
import { isExtra, isUsed, sameProduct } from '../../src/shared/same';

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

describe('names as shops write them', () => {
  it.each([
    ['Buds Air 5 Bluetooth &amp; Wired | Flipkart.com', 'Buds Air 5 Bluetooth & Wired'],
    ['Philips Air Fryer 4 L Price in India - Buy Online', 'Philips Air Fryer 4 L'],
    ['Fastrack Fastrack Revoltt FS1 Pro Smartwatch', 'Fastrack Revoltt FS1 Pro Smartwatch'],
    [
      'Samsung Galaxy S24 Ultra 5g (Gray, 512 Gb)*##*Titanium Gray~512 GB',
      'Samsung Galaxy S24 Ultra 5g (Gray, 512 Gb)',
    ],
    ['Inalsa Air Fryer, 200\uFFFDC Temperature Control', 'Inalsa Air Fryer, 200C Temperature Control'],
    ['Tic Tic Toy', 'Tic Tic Toy'],
  ])('%s', (written, clean) => expect(cleanName(written)).toBe(clean));

  it('takes no time over one that was made to be slow', () => {
    const start = performance.now();
    expect(cleanName(`${'*##*'.repeat(40_000)}\nx`).length).toBeLessThanOrEqual(240);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('knows when a name says nothing', () => {
    expect(isClear('Tech IT')).toBe(false);
    expect(isClear('?????? ???? 5420 | i5 11th Gen')).toBe(false);
    expect(isClear('OnePlus 13R 5g')).toBe(true);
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
    [
      'boAt Airdopes 141 Gen 2, 4 Mics ENx Tech, 48 Hrs Playback Bluetooth Earbuds',
      'boAt Airdopes 141 Gen 2 48Hrs Playback Bluetooth Earbuds',
    ],
    ['boAt Airdopes 141 Gen 2 Bluetooth Earbuds', 'boAt Airdopes 141 (2nd Gen) Bluetooth Earbuds'],
    ['Amazon Echo Dot (5th Gen) Smart Speaker', 'Amazon Echo Dot 5 Smart Speaker'],
    ['Apple AirPods Pro (2nd generation) Bluetooth Headset', 'Apple AirPods Pro 2 Bluetooth Headset'],
    ['HP 15s Laptop 12th Gen Intel Core i5 16GB 512GB SSD', 'HP 15s Laptop Intel Core i5 16GB 512GB SSD'],
    ['ASUS TUF Gaming F15 Core i5 12th Gen 16 GB 512 GB SSD', 'ASUS TUF Gaming F15 Core i5 16 GB 512 GB SSD'],
    ['OnePlus 11R 5G Snapdragon 8 Gen 2 16GB 256GB', 'OnePlus 11R 5G 16GB 256GB'],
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
    ['boAt Airdopes 141 Gen 2, 4 Mics ENx Tech, 48 Hrs Playback, Bluetooth Earbuds, TWS', 'boAt Airdopes 141'],
    ['Apple AirPods Pro (2nd generation) with MagSafe Case', 'Apple AirPods Pro with MagSafe Case'],
    ['Lenovo ThinkPad E14 Gen 5 Intel Core i5 13th Gen', 'Lenovo ThinkPad E14 Gen 4 Intel Core i5 13th Gen'],
  ])('%s is not %s', (one, two) => {
    expect(sameProduct(one, two)).toBe(false);
    expect(sameProduct(two, one)).toBe(false);
  });

  it('spots second-hand listings', () => {
    expect(isUsed('Apple iPhone 13 (Refurbished)')).toBe(true);
    expect(isUsed('https://shop.example/open-box-tv')).toBe(true);
    expect(isUsed('Latitude 5420 i5 11th Gen (Refab)')).toBe(true);
    expect(isUsed('Focused Light Lamp')).toBe(false);
  });
  it('spots things made for a product', () => {
    expect(isExtra('Earbuds VD Nano Glass for JBL TOUR PRO 2 TWS Earbuds')).toBe(true);
    expect(isExtra('Spigen Case Cover for Apple iPhone 16')).toBe(true);
    expect(isExtra('Wired Earphones with PET Diaphragm, 2Pin Cable for Audiophiles')).toBe(false);
    expect(isExtra('Fastrack Revoltt Smartwatch (Beige Strap, Free Size)')).toBe(false);
  });
});

describe('what sets a listing apart', () => {
  it.each([
    ['Apple iPhone 16 128 GB: 5G Mobile Phone with Camera Control, A18 Chip. Works with AirPods; White', 'White'],
    ['Apple iPhone 16 (Ultramarine, 128 GB)', '128 GB'],
    ['Surf Excel Easy Wash Detergent Powder, 1 kg (Pack of 2)', 'Pack of 2'],
    ['Sony WH-1000XM5 Wireless Headphones', null],
    ['Prestige Kettle, with a very long story about how well it boils water', null],
  ])('%s', (name, detail) => expect(detailIn(name)).toBe(detail));
});
