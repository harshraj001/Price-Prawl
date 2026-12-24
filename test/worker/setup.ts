import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { beforeEach, vi } from 'vitest';
import { answer, clearWorld } from './world';

beforeEach(async () => {
  await new Promise((done) => setTimeout(done, 10)); // lets the last test finish what it was saving
  clearWorld();
  vi.stubGlobal('fetch', answer);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await reset(); // every test starts with an empty database
  await applyD1Migrations(env.DB, env.MIGRATIONS);
});
