import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'rules', include: ['test/shared/**/*.test.ts'] } },
      {
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: {
              bindings: {
                MIGRATIONS: await readD1Migrations('./migrations'),
                ORIGIN: 'https://prawl.test',
                HISTORY_URL: 'https://history.test',
                VAPID_PUBLIC: '',
                VAPID_PRIVATE: '',
              },
            },
          })),
        ],
        // Real Workers, a real database, and no internet: every outside request is answered by test/worker/world.ts
        test: { name: 'worker', include: ['test/worker/**/*.test.ts'], setupFiles: ['test/worker/setup.ts'] },
      },
    ],
  },
});
