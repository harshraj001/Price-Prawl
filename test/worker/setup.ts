import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { beforeEach, vi } from 'vitest';
import { answer, clearWorld } from './world';

beforeEach(async () => {
  clearWorld();
  vi.stubGlobal('fetch', answer);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await reset(); // every test starts with an empty database
  await applyD1Migrations(env.DB, env.MIGRATIONS);
});
