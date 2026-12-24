import { today } from '../shared/days';
import type { Catch, ListView, Product, Purchase, Watch } from '../shared/types';
import { judge } from '../shared/verdict';
import { type Bindings, Oops } from './env';
import { readFresh, save } from './products';

/** A fall this steep is more often a mistake on the page than a sale. */
const TOO_GOOD = 0.4;
/** How long we keep looking after a target was reached, so the list can say if the price went back up. */
const AFTERWARDS = 14 * 86_400_000;

/**
 * Looks at the tracked products that have waited longest and records what they cost now.
 * Reaching a target and marking it as reached happen in one database step, so nobody is told twice.
 */
export async function checkTracked(
  env: Bindings,
  limit: number,
): Promise<{ checked: number; failed: number; caught: number }> {
  const { results } = await env.DB.prepare(
    `SELECT p.key, p.url, p.price, p.doubt, p.data FROM products p
     WHERE EXISTS (SELECT 1 FROM watches w WHERE w.key = p.key AND w.paused = 0 AND (w.caught_at IS NULL OR w.caught_at > ?))
     ORDER BY p.checked_at + MIN(p.failures, 12) * 1800000 LIMIT ?`,
  )
    .bind(Date.now() - AFTERWARDS, limit)
    .all<{ key: string; url: string; price: number; doubt: number | null; data: string }>();
  let failed = 0,
    caught = 0;
  for (const row of results) {
    const before = JSON.parse(row.data) as Product;
    try {
      const now = await readFresh(row.key, row.url, { id: before.shop, name: before.shopName });
      caught += await record(env, now, row.price, row.doubt);
    } catch (error) {
      failed++;
      console.warn('check failed', row.key, String(error));
      await env.DB.prepare('UPDATE products SET failures = failures + 1 WHERE key = ?').bind(row.key).run();
    }
  }
  return { checked: results.length - failed, failed, caught };
}

export async function record(env: Bindings, product: Product, before: number, doubt: number | null): Promise<number> {
  const { key, price } = product;
  if (price < before * TOO_GOOD && (doubt === null || Math.abs(doubt - price) > price * 0.05)) {
    // Remember it, but keep the old price until a second look agrees
    await env.DB.prepare('UPDATE products SET doubt = ?, checked_at = ? WHERE key = ?')
      .bind(price, Date.now(), key)
      .run();
    return 0;
  }
  const saves = [
    ...save(env, product),
    env.DB.prepare('UPDATE products SET doubt = NULL WHERE key = ? AND doubt IS NOT NULL').bind(key),
  ];
  if (!product.inStock) {
    await env.DB.batch(saves);
    return 0;
  }
  const at = Date.now(),
    waiting = 'key = ?1 AND paused = 0 AND caught_at IS NULL AND target >= ?2';
  const answers = await env.DB.batch([
    ...saves,
    env.DB.prepare(
      `INSERT INTO catches (user_id, key, price, target, at) SELECT user_id, key, ?2, target, ?3 FROM watches WHERE ${waiting}`,
    ).bind(key, price, at),
    env.DB.prepare(`UPDATE watches SET caught_at = ?3 WHERE ${waiting}`).bind(key, price, at),
  ]);
  return answers.at(-2)?.meta.changes ?? 0;
}

export async function getList(env: Bindings, user: string): Promise<ListView> {
  const [watches, catches, purchases] = await env.DB.batch<Record<string, never>>([
    env.DB.prepare(
      'SELECT w.*, p.data FROM watches w JOIN products p ON p.key = w.key WHERE w.user_id = ? ORDER BY w.added_at DESC',
    ).bind(user),
    env.DB.prepare(
      'SELECT c.*, p.data FROM catches c JOIN products p ON p.key = c.key WHERE c.user_id = ? ORDER BY c.at DESC LIMIT 40',
    ).bind(user),
    env.DB.prepare('SELECT * FROM purchases WHERE user_id = ? ORDER BY at DESC LIMIT 200').bind(user),
  ]);
  const own = await ownHistory(env, user),
    now = today();
  const things = (
    watches!.results as unknown as {
      key: string;
      start: number;
      target: number;
      paused: number;
      caught_at: number | null;
      added_at: number;
      data: string;
    }[]
  ).map((row): Watch => {
    const product = JSON.parse(row.data) as Product,
      verdict = judge(product.source === 'shop' ? { ...product, history: own.get(row.key) ?? [] } : product, now);
    return {
      key: row.key,
      url: product.url,
      name: product.name,
      image: product.image,
      shopName: product.shopName,
      price: product.price,
      start: row.start,
      target: row.target,
      low: verdict.low,
      usual: verdict.usual,
      answer: verdict.answer,
      paused: !!row.paused,
      caught: row.caught_at !== null,
      addedAt: row.added_at,
    };
  });
  const seen = (
    catches!.results as unknown as {
      id: number;
      key: string;
      price: number;
      target: number;
      at: number;
      read_at: number | null;
      data: string;
    }[]
  ).map((row): Catch => {
    const product = JSON.parse(row.data) as Product;
    return {
      id: row.id,
      key: row.key,
      name: product.name,
      image: product.image,
      price: row.price,
      target: row.target,
      at: row.at,
      unread: row.read_at === null,
    };
  });
  const bought = (purchases!.results as unknown as Omit<Purchase, 'saved'>[]).map(
    ({ id, name, price, usual, at }): Purchase => ({ id, name, price, usual, saved: Math.max(0, usual - price), at }),
  );
  return {
    watches: things,
    catches: seen,
    purchases: bought,
    saved: bought.reduce((sum, item) => sum + item.saved, 0),
  };
}
async function ownHistory(env: Bindings, user: string): Promise<Map<string, Product['history']>> {
  const { results } = await env.DB.prepare(
    'SELECT s.key, s.day, s.price FROM prices s JOIN watches w ON w.key = s.key WHERE w.user_id = ? AND s.day > ? ORDER BY s.key, s.day',
  )
    .bind(user, today() - 181)
    .all<{ key: string; day: number; price: number }>();
  const out = new Map<string, Product['history']>();
  for (const { key, day, price } of results) out.set(key, [...(out.get(key) ?? []), [day, day, price]]);
  return out;
}

export async function addWatch(env: Bindings, user: string, key: string, target: number): Promise<void> {
  const product = await env.DB.prepare('SELECT price FROM products WHERE key = ?').bind(key).first<{ price: number }>();
  if (!product) throw new Oops(404, { code: 'not-found', error: 'Open that product first, then track it.' });
  if (target >= product.price)
    throw new Oops(400, { code: 'bad-input', error: 'Pick a price below what it costs now.' });
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM watches WHERE user_id = ? AND key <> ?')
    .bind(user, key)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= 60)
    throw new Oops(409, { code: 'bad-input', error: 'Your list is full. Remove something to make room.' });
  await env.DB.prepare(
    `INSERT INTO watches (user_id, key, start, target, added_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (user_id, key) DO UPDATE SET target = excluded.target, paused = 0, caught_at = NULL`,
  )
    .bind(user, key, product.price, target, Date.now())
    .run();
}
