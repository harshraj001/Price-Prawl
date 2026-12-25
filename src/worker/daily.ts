import { calendar, today } from '../shared/days';
import { isClear } from '../shared/names';
import type { Daily, DailyRound, Deal, Product, Stretch } from '../shared/types';
import type { Bindings } from './env';
import { readNote } from './notes';
import { record } from './record';
import { sourceFailed, sourceWorks } from './rest';
import { readProduct } from './sources/history';

const ROUNDS = 5,
  FIRST_GAME = 20_812; // 25 December 2026

/** Prices worth playing with: plenty of them, moving up and down, with a low that isn't on the very first or last day. */
export function playable(
  product: Pick<Product, 'history' | 'name' | 'image' | 'shopName'>,
  now: number,
): DailyRound | null {
  const days = calendar(product.history, now, 180),
    known = days.filter((day): day is number => day !== null);
  if (known.length < 60 || !product.image || !isClear(product.name)) return null;
  const low = Math.min(...known),
    high = Math.max(...known),
    changes = known.filter((price, i) => i > 0 && price !== known[i - 1]).length,
    at = days.indexOf(low);
  if (low > high * 0.93 || low < high * 0.2 || changes < 6 || at < 25 || at > 165) return null;
  const from = now - 179,
    history = product.history.filter((s) => s[1] >= from).map(([a, b, p]): Stretch => [Math.max(a, from), b, p]);
  return { name: product.name.slice(0, 80), image: product.image, shopName: product.shopName, history, low, high };
}

/**
 * Builds up tomorrow's game a product at a time, from things people looked at and today's deals.
 * While the price source wants to be left alone, what we already have has to do.
 */
export async function prepareGame(env: Bindings, day: number, resting = false): Promise<number> {
  const row = await env.DB.prepare('SELECT rounds FROM games WHERE day = ?').bind(day).first<{ rounds: string }>(),
    rounds = row ? (JSON.parse(row.rounds) as DailyRound[]) : [];
  if (rounds.length >= ROUNDS) return rounds.length;
  const used = new Set([...(await recentNames(env, day)), ...rounds.map((round) => round.name)]);
  const add = (product: Product) => {
    const round = playable(product, today());
    if (round && !used.has(round.name) && rounds.length < ROUNDS) {
      rounds.push(round);
      used.add(round.name);
      return true;
    }
    return false;
  };
  // Starts somewhere at random, takes the next few that have a story to tell, and goes on from the top at the end
  const last = await env.DB.prepare('SELECT MAX(rowid) AS n FROM products').first<{ n: number | null }>(),
    start = Math.ceil(Math.random() * (last?.n ?? 0)),
    some = (where: string) =>
      `SELECT * FROM (SELECT data FROM products WHERE rowid ${where} AND json_array_length(data, '$.history') > 6 LIMIT 12)`;
  const { results } = await env.DB.prepare(`${some('>= ?1')} UNION ALL ${some('< ?1')} LIMIT 12`)
    .bind(start)
    .all<{ data: string }>();
  let added = 0;
  for (const { data } of results) if (added < 1 && add(JSON.parse(data) as Product)) added++;
  if (!added && !resting) {
    const deals = (await readNote<{ deals: Deal[] }>(env, 'deals'))?.value.deals ?? [],
      pick = deals[Math.floor(Math.random() * deals.length)],
      key = pick && /^(\d+)-(\d+)$/.exec(pick.key);
    if (key)
      try {
        const product = await readProduct(+key[1]!, +key[2]!);
        add(product);
        await record(env, product);
        await sourceWorks(env);
      } catch (error) {
        await sourceFailed(env, error); // another one next time
      }
  }
  await env.DB.prepare(
    'INSERT INTO games (day, rounds) VALUES (?, ?) ON CONFLICT DO UPDATE SET rounds = excluded.rounds',
  )
    .bind(day, JSON.stringify(rounds))
    .run();
  return rounds.length;
}
/** What was played lately. A game that still isn't ready on its own day may repeat something from last week: that beats having none. */
async function recentNames(env: Bindings, day: number): Promise<string[]> {
  const back = day > today() ? 14 : 3;
  const { results } = await env.DB.prepare('SELECT rounds FROM games WHERE day >= ? AND day <> ?')
    .bind(day - back, day)
    .all<{ rounds: string }>();
  return results.flatMap((row) => (JSON.parse(row.rounds) as DailyRound[]).map((round) => round.name));
}

/** Whether a score still counts: the game of today, of a visitor around midnight, or an older one that we still hand out. */
export const isOpen = async (env: Bindings, day: number): Promise<boolean> =>
  Math.abs(day - today()) <= 1 || day === (await getGame(env)).day;

export async function getGame(env: Bindings): Promise<Daily> {
  const now = today(),
    row = await env.DB.prepare(
      `SELECT day, rounds, (SELECT COALESCE(SUM(players), 0) FROM scores WHERE scores.day = games.day) AS plays
       FROM games WHERE day <= ? AND json_array_length(rounds) >= ? ORDER BY day DESC LIMIT 1`,
    )
      .bind(now, ROUNDS)
      .first<{ day: number; rounds: string; plays: number }>();
  if (!row) return { day: now, number: 0, rounds: [], plays: 0 };
  return {
    day: row.day,
    number: row.day - FIRST_GAME + 1,
    rounds: JSON.parse(row.rounds) as DailyRound[],
    plays: row.plays,
  };
}
export async function addScore(env: Bindings, day: number, score: number): Promise<{ plays: number; better: number }> {
  const [, scores] = await env.DB.batch<{ score: number; players: number }>([
      env.DB.prepare(
        'INSERT INTO scores (day, score, players) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET players = players + 1',
      ).bind(day, score),
      env.DB.prepare('SELECT score, players FROM scores WHERE day = ?').bind(day),
    ]),
    results = scores!.results,
    plays = results.reduce((sum, row) => sum + row.players, 0),
    below = results.reduce((sum, row) => sum + (row.score < score ? row.players : 0), 0);
  return { plays, better: plays > 1 ? Math.round((below / (plays - 1)) * 100) : 100 };
}
