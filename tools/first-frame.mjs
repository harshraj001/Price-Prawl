// Runs after `vite build`. Draws the home page into dist/index.html, so visitors see it before any script has loaded.
import { readFile, writeFile } from 'node:fs/promises';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

const FILE = 'dist/index.html',
  EMPTY = '<template id="drawn"></template>';
// The pages ask the browser a few things while they load. These are the answers of someone new, in daylight
const nothing = () => {},
  browser = {
    matchMedia: () => ({ matches: false, addEventListener: nothing }),
    localStorage: { getItem: () => null },
    addEventListener: nothing,
    setInterval: nothing,
    innerWidth: 1280,
    document: { addEventListener: nothing, documentElement: { dataset: {}, classList: { toggle: nothing } } },
  };
const page = await readFile(FILE, 'utf8');
browser.document.documentElement.dataset.pictures = page.match(/data-pictures="(\w*)"/)[1];
for (const [name, value] of Object.entries(browser))
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

const vite = await createServer({
  configFile: false,
  appType: 'custom',
  logLevel: 'error',
  plugins: [react()],
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
try {
  const { firstFrame } = await vite.ssrLoadModule('/src/web/first.tsx');
  delete globalThis.document; // React and the router take a missing document to mean "not in a browser"
  // React asks for the cat's pictures ahead of time, but the visitor may have another cat
  const frame = (await firstFrame()).replace(/<link rel="preload"[^>]*>/g, '');
  if (!page.includes(EMPTY) || !frame.includes('<h1>')) throw new Error('The home page could not be drawn');
  if (frame.includes('<script'))
    throw new Error('The drawn page has a script in it, which the security headers refuse');
  await writeFile(
    FILE,
    page.replace('<body>', '<body data-a="buy">').replace(EMPTY, () => `<template id="drawn">${frame}</template>`),
  );
  console.log(`Drew the home page into ${FILE} (${Math.round(frame.length / 1024)} kB)`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
await vite.close();
process.exit(); // the pages leave timers behind
