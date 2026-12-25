/**
 * Draws public/cats, public/art and public/icons in a real browser: `npm run pictures`, or `npm run pictures -- share` for one part.
 * `cats` takes long, and is only drawn when asked for. `small` makes the smaller copies of them again.
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { createServer } from 'vite';

const only = process.argv[2] ?? 'icons,scenes,share',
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
  await page.exposeFunction('save', (name, data) => {
    const path = resolve(folder, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));
    count++;
  });
  for (const part of only.split(',')) {
    if (part === 'small') continue;
    await page.goto(`http://127.0.0.1:5198/tools/pictures/index.html?only=${part}`);
    await page.waitForFunction('window.done === true', null, { timeout: 120_000 });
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
  if (/cats|small/.test(only)) await small();
} finally {
  await browser.close();
  await server.close();
}
