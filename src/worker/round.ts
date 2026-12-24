import { today } from '../shared/days';
import { prepareGame, refreshDeals } from './daily';
import type { Bindings } from './env';
import { writeNote } from './notes';
import { sendWaiting } from './push';
import { refreshExamples } from './showcase';
import { checkTracked } from './watching';

/**
 * The cat's round, every few minutes. One job failing must not stop the others.
 * Work is split into small pieces because the free plan gives each run very little processor time.
 */
export async function goRound(env: Bindings, minute: number): Promise<void> {
  const jobs: [string, () => Promise<unknown>][] = [
    ['tracked', () => checkTracked(env, 3)],
    ['push', () => sendWaiting(env)],
  ];
  const turn = Math.floor(minute / 5) % 6;
  if (turn === 0 || turn === 3) jobs.push(['examples', () => refreshExamples(env)]);
  if (turn === 1) jobs.push(['deals', () => refreshDeals(env)]);
  if (turn === 2 || turn === 4)
    jobs.push([
      'game',
      async () => {
        const now = today();
        if ((await prepareGame(env, now)) >= 5) await prepareGame(env, now + 1);
      },
    ]);
  if (turn === 5) jobs.push(['tidy', () => tidyUp(env)]);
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
    env.DB.prepare('DELETE FROM games WHERE day < ?').bind(today() - 60),
    env.DB.prepare('DELETE FROM scores WHERE day < ?').bind(today() - 60),
  ]);
}
