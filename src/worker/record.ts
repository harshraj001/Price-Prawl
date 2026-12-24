import { today } from '../shared/days';
import type { Product } from '../shared/types';
import type { Bindings } from './env';

/** A fall this steep is more often a mistake on the page than a sale. */
const TOO_GOOD = 0.4,
  /** The price source keeps its pages for a few minutes, so looking again any sooner only shows the same page. */
  SECOND_LOOK = 10 * 60_000;

/** What we knew before this reading. */
export interface Before {
  price: number;
  /** A price that fell too far to believe the first time. */
  doubt: number | null;
  doubt_at: number | null;
}

/** Saves what we read, plus one price a day for shops that publish no history of their own. */
export function save(env: Bindings, product: Product): D1PreparedStatement[] {
  const keep = env.DB.prepare(
    `INSERT INTO products (key, url, data, price, checked_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (key) DO UPDATE SET data = excluded.data, price = excluded.price, checked_at = excluded.checked_at, failures = 0, doubt = NULL, doubt_at = NULL`,
  ).bind(
    product.key,
    product.url,
    JSON.stringify(product.source === 'shop' ? { ...product, history: [] } : product),
    product.price,
    product.checkedAt,
  );
  if (product.source !== 'shop') return [keep];
  return [
    keep,
    env.DB.prepare(
      'INSERT INTO prices (key, day, price) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET price = excluded.price',
    ).bind(product.key, today(), product.price),
  ];
}

/**
 * Every reading goes through here, whoever asked for it, so a drop is noticed even when a visitor sees it first.
 * Reaching a target and marking it as reached happen in one database step, so nobody is told twice.
 * Answers how many people's targets were reached, and whether we believed the price at all.
 */
export async function record(
  env: Bindings,
  product: Product,
  before?: Before | null,
): Promise<{ caught: number; believed: boolean }> {
  const { key, price } = product,
    was =
      before === undefined
        ? await env.DB.prepare('SELECT price, doubt, doubt_at FROM products WHERE key = ?').bind(key).first<Before>()
        : before;
  if (was && price < was.price * TOO_GOOD) {
    // Remember it, but keep the old price until a second look agrees
    const again = was.doubt !== null && Math.abs(was.doubt - price) <= price * 0.05;
    if (!again)
      await env.DB.prepare('UPDATE products SET doubt = ?, doubt_at = ? WHERE key = ?')
        .bind(price, Date.now(), key)
        .run();
    if (!again || Date.now() - (was.doubt_at ?? 0) < SECOND_LOOK) return { caught: 0, believed: false };
  }
  const saves = save(env, product);
  if (!was || !product.inStock) {
    await env.DB.batch(saves);
    return { caught: 0, believed: true };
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
  return { caught: answers.at(-2)?.meta.changes ?? 0, believed: true };
}
