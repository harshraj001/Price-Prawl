/** Draws public/cats, public/art and public/icons in a real browser: `npm run pictures`, or `npm run pictures -- share` for one part */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const only = process.argv[2] ?? 'icons,scenes,share',
  folder = resolve(import.meta.dirname, '../public');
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
    await page.goto(`http://127.0.0.1:5198/tools/pictures/index.html?only=${part}`);
    await page.waitForFunction('window.done === true', null, { timeout: 120_000 });
    if (part === 'share') {
      await page.screenshot({
        path: resolve(folder, 'art/share.jpg'),
        type: 'jpeg',
        quality: 86,
        clip: { x: 0, y: 0, width: 1200, height: 630 },
      });
      count++;
    }
  }
  console.log(`${count} pictures drawn`);
} finally {
  await browser.close();
  await server.close();
}
