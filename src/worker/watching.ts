import { today } from '../shared/days';
import type { Catch, ListView, Product, Purchase, Watch } from '../shared/types';
import { bestElsewhere, judge } from '../shared/verdict';
import { issue, redeem } from './account';
import { type Bindings, Oops } from './env';
import { readFresh } from './products';
import { type Before, record } from './record';
import { sourceFailed, sourceWorks } from './rest';

/** How long we keep looking after a target was reached, so the list can say if the price went back up. */
const AFTERWARDS = 14 * 86_400_000;

/** Looks at the tracked products that have waited longest and records what they cost now. */
export async function checkTracked(
  env: Bindings,
  limit: number,
  /** Leaves the price source alone. Shops we read ourselves are still looked at. */
  resting = false,
): Promise<{ checked: number; failed: number; caught: number }> {
  // Marked as tried before anything is read, so even a page that breaks this run can't be first in line again
  const { results } = await env.DB.prepare(
    `UPDATE products SET tried_at = ?1 WHERE key IN (
       SELECT key FROM products INDEXED BY products_queue WHERE key IN (SELECT key FROM watches WHERE paused = 0 AND (caught_at IS NULL OR caught_at > ?2))
       AND (?4 = 0 OR key NOT GLOB '[0-9]*')
       ORDER BY MAX(checked_at, tried_at) + MIN(failures, 12) * 1800000 LIMIT ?3
     ) RETURNING key, url, price, doubt, doubt_at, data`,
  )
    .bind(Date.now(), Date.now() - AFTERWARDS, limit, resting ? 1 : 0)
    .all<Before & { key: string; url: string; data: string }>();
  let failed = 0,
    caught = 0;
  for (const row of results) {
    const { shop, shopName } = JSON.parse(row.data) as Product,
      listed = /^\d/.test(row.key); // its price comes from the price source
    try {
      const product = await readFresh(row.key, row.url, { id: shop, name: shopName });
      caught += (await record(env, product, row)).caught;
      if (listed) await sourceWorks(env);
    } catch (error) {
      failed++;
      console.warn('check failed', row.key, String(error));
      if (listed && (await sourceFailed(env, error))) break; // the others would hear the same
      await env.DB.prepare('UPDATE products SET failures = failures + 1 WHERE key = ?').bind(row.key).run();
    }
  }
  return { checked: results.length - failed, failed, caught };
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
      verdict = judge(product.source === 'shop' ? { ...product, history: own.get(row.key) ?? [] } : product, now),
      best = bestElsewhere(product);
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
      inStock: product.inStock,
      addedAt: row.added_at,
      checkedAt: product.checkedAt,
      elsewhere: best && { shop: best.shop, price: best.price },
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

/** What it costs now, if that's more than someone wants to pay. Asked before anything is saved for them. */
export async function priceAbove(env: Bindings, key: string, target: number): Promise<number> {
  const product = await env.DB.prepare('SELECT price FROM products WHERE key = ?').bind(key).first<{ price: number }>();
  if (!product) throw new Oops(404, { code: 'not-found', error: 'Open that product first, then track it.' });
  if (target >= product.price)
    throw new Oops(400, { code: 'bad-input', error: 'Pick a price below what it costs now.' });
  return product.price;
}
async function needRoom(env: Bindings, user: string, key: string): Promise<void> {
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM watches WHERE user_id = ? AND key <> ?')
    .bind(user, key)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= 60)
    throw new Oops(409, { code: 'bad-input', error: 'Your list is full. Remove something to make room.' });
}
export async function addWatch(env: Bindings, user: string, key: string, target: number, start: number): Promise<void> {
  await needRoom(env, user, key);
  await env.DB.prepare(
    `INSERT INTO watches (user_id, key, start, target, added_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, key) DO UPDATE SET target = excluded.target, paused = 0, caught_at = NULL`,
  )
    .bind(user, key, start, target, Date.now())
    .run();
}

/** A watch exactly as it was when it left the list. */
export interface Removed {
  key: string;
  start: number;
  target: number;
  paused: number;
  caught_at: number | null;
  added_at: number;
}
const ticketFor = (user: string, { key, start, target, paused, caught_at, added_at }: Removed): string =>
  JSON.stringify([user, key, start, target, paused, caught_at, added_at]);

/**
 * Takes a product off the list, together with whatever else has to happen, and hands back what was there.
 * A ticket remembers it for a few minutes, so an undo can only bring back a watch that really existed.
 */
export async function removeWatch(
  env: Bindings,
  user: string,
  key: string,
  also: D1PreparedStatement[] = [],
): Promise<{ was: Removed | null; others: D1Result[] }> {
  const [gone, ...others] = await env.DB.batch([
      env.DB.prepare(
        'DELETE FROM watches WHERE user_id = ? AND key = ? RETURNING key, start, target, paused, caught_at, added_at',
      ).bind(user, key),
      ...also,
    ]),
    was = (gone!.results[0] as Removed | undefined) ?? null;
  if (!was) return { was, others };
  // It's gone already. Without a ticket there's no undo, but that's no reason to say it failed
  const issued = await issue(env, 'undo', ticketFor(user, was), user, 5).then(
    () => true,
    () => false,
  );
  return { was: issued ? was : null, others };
}
/** Puts it back, and forgets the purchase that took it away. If they asked for a new price in between, that one stays. */
export async function putBack(env: Bindings, user: string, was: Removed, purchase = 0): Promise<void> {
  await needRoom(env, user, was.key);
  if (!(await redeem(env, 'undo', ticketFor(user, was))))
    throw new Oops(409, { code: 'bad-input', error: "It's too late to undo that. You can add the product again." });
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO watches (user_id, key, start, target, paused, caught_at, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(user, was.key, was.start, was.target, was.paused, was.caught_at, was.added_at),
    env.DB.prepare('DELETE FROM purchases WHERE user_id = ? AND id = ?').bind(user, purchase),
  ]);
}
