import { today } from '../shared/days';
import { prepareGame } from './daily';
import { readLists } from './deals';
import type { Bindings } from './env';
import { writeNote } from './notes';
import { restingUntil } from './rest';
import { refreshExamples } from './showcase';
import { checkTracked } from './watching';

/**
 * The cat's round, every few minutes. One job failing must not stop the others.
 * Work is split into small pieces because the free plan gives each run very little processor time.
 */
export async function goRound(env: Bindings, minute: number): Promise<void> {
  const resting = await restingUntil(env);
  const jobs: [string, () => Promise<unknown>][] = [['tracked', () => checkTracked(env, 3, !!resting)]];
  const turn = Math.floor(minute / 5) % 6;
  if (!resting && (turn === 0 || turn === 3)) jobs.push(['examples', () => refreshExamples(env)]);
  if (turn === 1) jobs.push(['deals', () => readLists(env)]);
  if (turn === 2 || turn === 4)
    jobs.push([
      'game',
      async () => {
        const now = today(),
          ready = await prepareGame(env, now, !!resting);
        return { today: ready, tomorrow: ready >= 5 ? await prepareGame(env, now + 1, !!resting) : 0 };
      },
    ]);
  if (turn === 5) jobs.push(['tidy', () => tidyUp(env)]);
  if (turn === 0) jobs.push(['shelves', () => clearShelves(env)]);
  const report: Record<string, unknown> = {};
  for (const [name, run] of jobs)
    try {
      report[name] = await run();
    } catch (error) {
      report[name] = `failed: ${String(error)}`;
      console.error('round', name, error);
    }
  await writeNote(env, 'round', report);
}
async function tidyUp(env: Bindings): Promise<void> {
  const now = Date.now(),
    day = 86_400_000;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM tickets WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM sessions WHERE seen_at < ?').bind(now - 365 * day),
    env.DB.prepare(
      'DELETE FROM users WHERE created_at < ?1 AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = users.id) AND NOT EXISTS (SELECT 1 FROM passkeys k WHERE k.user_id = users.id)',
    ).bind(now - day),
    // Empty lists that nobody has come back to
    env.DB.prepare(
      `DELETE FROM users WHERE created_at < ?1 AND NOT EXISTS (SELECT 1 FROM passkeys WHERE user_id = users.id)
       AND NOT EXISTS (SELECT 1 FROM watches WHERE user_id = users.id) AND NOT EXISTS (SELECT 1 FROM purchases WHERE user_id = users.id)
       AND NOT EXISTS (SELECT 1 FROM catches WHERE user_id = users.id)
       AND NOT EXISTS (SELECT 1 FROM sessions WHERE user_id = users.id AND seen_at > ?1)`,
    ).bind(now - 30 * day),
    // Things people stopped looking at, and pages that never open
    env.DB.prepare('DELETE FROM finds WHERE (off = 0 AND listed < ?) OR failures > 6').bind(now - 7 * day),
    env.DB.prepare('DELETE FROM sales WHERE seen_at < ?').bind(now - 3 * day),
    env.DB.prepare('DELETE FROM games WHERE day < ?').bind(today() - 60),
    env.DB.prepare('DELETE FROM scores WHERE day < ?').bind(today() - 60),
  ]);
}

/**
 * Products nobody tracks are only kept so the next visitor gets a quick answer. This stops them from filling the database.
 * One whose price we wrote down on two days of the last week stays: that record is growing, and nobody else has it.
 */
const SHELF = 8000,
  AT_ONCE = 2000;
export async function clearShelves(env: Bindings, shelf = SHELF): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT key FROM products WHERE key NOT IN (SELECT key FROM watches) AND key NOT IN (SELECT key FROM catches)
     AND key NOT IN (SELECT key FROM sales)
     AND (key GLOB '[0-9]*' OR (SELECT COUNT(*) FROM prices WHERE prices.key = products.key AND day > ?3) < 2)
     ORDER BY checked_at DESC LIMIT ?1 OFFSET ?2`,
  )
    .bind(AT_ONCE, shelf, today() - 7)
    .all<{ key: string }>();
  if (!results.length) return 0;
  const keys = JSON.stringify(results.map((row) => row.key)),
    these = 'IN (SELECT value FROM json_each(?))';
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM prices WHERE key ${these}`).bind(keys),
    env.DB.prepare(`DELETE FROM links WHERE key ${these}`).bind(keys),
    env.DB.prepare(`DELETE FROM products WHERE key ${these} AND key NOT IN (SELECT key FROM watches)`).bind(keys),
  ]);
  return results.length;
}
