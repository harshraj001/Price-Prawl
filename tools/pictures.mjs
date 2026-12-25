/**
 * Draws public/cats, public/art and public/icons in a real browser: `npm run pictures`, or `npm run pictures -- share` for one part.
 * `cats` and `jar` take long, and are only drawn when asked for. `happy` is just the cats with a fish. `small` makes the smaller copies of them again.
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { createServer } from 'vite';

const only = process.argv[2] ?? 'icons,faces,scenes,flats,share',
  folder = resolve(import.meta.dirname, '../public');
/** The home page shows these cats at 134 to 232 pixels. Copies of 400 are sharp on any screen, and a third of the bytes. */
async function small() {
  const cats = resolve(folder, 'cats'),
    names = readdirSync(cats).filter((name) => /-(happy|asleep|away|puzzled)\.webp$/.test(name));
  for (const name of names)
    await sharp(resolve(cats, name))
      .resize({ height: 400 })
      .webp({ quality: 84, alphaQuality: 90, effort: 6 })
      .toFile(resolve(cats, name.replace('.webp', '-small.webp')));
  console.log(`${names.length} smaller copies`);
}

/** The best WebP that stays under 60 kB. */
async function light(png, name) {
  const picture = name.endsWith('coin.webp') ? sharp(png).trim().resize({ width: 150 }) : sharp(png);
  for (let quality = 90; ; quality -= 3) {
    const made = await picture.clone().webp({ quality, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer();
    if (made.length < 60_000 || quality < 40) {
      console.log(`${name}: ${made.length} bytes at quality ${quality}`);
      return made;
    }
  }
}

const server = await createServer({ server: { port: 5198, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 860 } });
  let count = 0;
  page.on('pageerror', (error) => console.error(error.message));
  page.on('console', (message) => message.type() === 'log' && console.log(message.text()));
  await page.exposeFunction('save', async (name, data) => {
    const path = resolve(folder, name);
    mkdirSync(dirname(path), { recursive: true });
    const bytes = Buffer.from(data.split(',')[1], 'base64');
    writeFileSync(path, /png;.*/.test(data.slice(0, 30)) && name.endsWith('.webp') ? await light(bytes, name) : bytes);
    count++;
  });
  for (const part of only.split(',')) {
    if (part === 'small') continue;
    await page.goto(
      `http://127.0.0.1:5198/tools/pictures/index.html?only=${part}${process.argv[3] ? `&${process.argv[3]}` : ''}`,
    );
    await page.waitForFunction('window.done === true', null, { timeout: part === 'jar' ? 900_000 : 120_000 });
    if (part !== 'share') continue;
    for (const name of ['site', 'buy', 'wait', 'else', 'unsure']) {
      await page.evaluate((card) => window.share(card), name);
      const shot = await page.locator('#share').screenshot({ type: 'png' });
      // JPEG, because not every messenger reads WebP
      await sharp(shot)
        .jpeg({ quality: 80, mozjpeg: true })
        .toFile(resolve(folder, name === 'site' ? 'art/share.jpg' : `art/share-${name}.jpg`));
      count++;
    }
  }
  console.log(`${count} pictures drawn`);
  if (/cats|happy|small/.test(only)) await small();
} finally {
  await browser.close();
  await server.close();
}
