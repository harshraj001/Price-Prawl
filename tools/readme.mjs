/**
 * Draws docs/images and docs/brand for the README. Start the site first (`npm run dev`), then: `npm run readme`
 * The phones show the real pages, so SITE can also be the live address.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { createServer } from 'vite';

const SITE = process.env.SITE ?? 'http://localhost:5173',
  PRODUCTS = { buy: '2-140602153', wait: '2-166257614', other: '63-58942137', ask: '63-81700457' },
  RATE = 15, // pictures a second
  COUNT = 64,
  CAT = { size: 720, left: 862, top: 14 },
  images = resolve(import.meta.dirname, '../docs/images'),
  brand = resolve(import.meta.dirname, '../docs/brand');
for (const folder of [images, brand]) mkdirSync(folder, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});

/** Real screens of the site, the way a phone shows them. */
async function screens() {
  // Reduced motion stops the cat from blinking just then
  const visitor = (colorScheme, reducedMotion = 'no-preference') =>
    browser.newContext({
      reducedMotion,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      colorScheme,
    });
  const shoot = async (context, path, act) => {
    const page = await context.newPage();
    await page.goto(SITE + path);
    await page.waitForTimeout(8000); // the cat has waved and the street has risen
    await act?.(page);
    const shot = await page.screenshot({ type: 'png' });
    await page.close();
    return `data:image/png;base64,${shot.toString('base64')}`;
  };
  const day = await visitor('light'),
    night = await visitor('dark'),
    owner = await visitor('light', 'reduce');
  const own = async () => {
    // Asking to be told makes a list, which the next screen shows
    const ask = await shoot(owner, `/p/${PRODUCTS.ask}`, async (page) => {
      await page
        .getByRole('button', { name: /Tell me/ })
        .first()
        .click();
      await page.waitForTimeout(1500);
    });
    await shoot(owner, `/p/${PRODUCTS.ask}`, async (page) => {
      await page
        .getByRole('button', { name: /Tell me/ })
        .first()
        .click();
      await page.locator('dialog button[type=submit]').click();
      await page.waitForTimeout(2500);
    });
    return { ask, list: await shoot(owner, '/list') };
  };
  const [buy, wait, other, deals, game, mine] = await Promise.all([
    shoot(day, `/p/${PRODUCTS.buy}`),
    shoot(day, `/p/${PRODUCTS.wait}`),
    shoot(day, `/p/${PRODUCTS.other}`),
    shoot(day, '/deals', async (page) => {
      await page.evaluate(() => {
        const kinds = document.querySelector('.seg');
        scrollTo({ top: kinds.getBoundingClientRect().top + scrollY - 26, behavior: 'instant' });
      });
      await page.waitForTimeout(1500); // the photos below have loaded
    }),
    shoot(night, '/play', async (page) => {
      await page.locator('.play .btn').click();
      await page.waitForTimeout(3300);
    }),
    own(),
  ]);
  return { buy, wait, other, deals, game, ...mine };
}

const server = await createServer({ server: { port: 5198, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (error) => console.error(error.message));
  page.on('console', (message) => message.type() === 'log' && console.log(message.text()));
  const [shots] = await Promise.all([
    screens(),
    page.goto('http://127.0.0.1:5198/tools/pictures/readme.html').then(() => page.waitForFunction('window.build')),
  ]);
  await page.evaluate((all) => window.build(all), shots);

  const take = (id) => page.locator(`#${id}`).screenshot({ type: 'png', omitBackground: true });
  for (const id of ['answers', 'street', 'shops', 'phones', 'cats', 'how', 'try'])
    await sharp(await take(id))
      .webp({ quality: 86, alphaQuality: 90, effort: 6 })
      .toFile(resolve(images, `${id}.webp`));

  // The waving cat goes in front of the street, picture by picture
  const street = await take('hero'),
    cats = await page.evaluate(([size, count, rate]) => window.film(size, count, rate), [CAT.size, COUNT, RATE]);
  const frames = await Promise.all(
    cats.map(async (cat) =>
      sharp(
        await sharp(street)
          .composite([{ input: Buffer.from(cat.split(',')[1], 'base64'), left: CAT.left, top: CAT.top }])
          .png()
          .toBuffer(),
      )
        .resize({ width: 1280 })
        .png()
        .toBuffer(),
    ),
  );
  await sharp(frames, { join: { animated: true } })
    .webp({ quality: 78, alphaQuality: 80, effort: 5, minSize: true, loop: 0, delay: Math.round(1000 / RATE) })
    .toFile(resolve(images, 'hero.webp'));
  await sharp(frames[26]).webp({ quality: 88 }).toFile(resolve(images, 'hero-still.webp'));

  const mark = await page.evaluate(() => window.logo());
  writeFileSync(resolve(brand, 'logo.svg'), `${mark}\n`);
  await sharp(Buffer.from(mark), { density: 1152 }).resize(1024).png().toFile(resolve(brand, 'logo.png'));
  for (const id of ['wordmark-light', 'wordmark-dark'])
    await sharp(await take(id))
      .png({ compressionLevel: 9 })
      .toFile(resolve(brand, `${id}.png`));
  console.log('Drew docs/images and docs/brand');
} finally {
  await browser.close();
  await server.close();
}
