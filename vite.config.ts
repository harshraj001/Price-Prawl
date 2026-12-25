import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// `npm run dev` runs this next to `wrangler dev`. Vite serves the pages, the Worker answers everything below.
const worker = { target: 'http://127.0.0.1:8787', changeOrigin: false };

/** Tells the page which version of the pictures it shows. See src/web/lib/pictures.ts */
const pictures: Plugin = {
  name: 'pictures',
  apply: 'build',
  transformIndexHtml(page) {
    const hash = createHash('sha256');
    for (const folder of ['public/art', 'public/cats'])
      for (const name of readdirSync(folder).sort()) hash.update(name).update(readFileSync(`${folder}/${name}`));
    return page.replace('data-pictures=""', `data-pictures="${hash.digest('hex').slice(0, 8)}"`);
  },
};

export default defineConfig({
  plugins: [react(), pictures],
  server: { proxy: { '/api': worker, '/sitemap.xml': worker, '/robots.txt': worker } },
  build: { target: 'es2023', chunkSizeWarningLimit: 700 },
});
