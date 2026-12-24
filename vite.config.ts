import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `npm run dev` runs this next to `wrangler dev`. Vite serves the pages, the Worker answers everything below.
const worker = { target: 'http://127.0.0.1:8787', changeOrigin: false };

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': worker, '/sitemap.xml': worker, '/robots.txt': worker } },
  build: { target: 'es2023', chunkSizeWarningLimit: 700 },
});
