import { extend, today, withReading } from '../shared/days';
import { shopById } from '../shared/shops';
import type { Product, ProductView, Shop, Stretch } from '../shared/types';
import { judge } from '../shared/verdict';
import { type Bindings, Oops } from './env';
import { readProduct } from './sources/buyhatke';
import { readFeed, readPage } from './sources/shop';

interface Row {
  key: string;
  url: string;
  data: string;
  price: number;
  checked_at: number;
}
const FRESH = 30 * 60_000;
const FROM_HISTORY = /^(\d{1,6})-(\d{1,12})$/;
export const isKey = (key: string): boolean => FROM_HISTORY.test(key) || /^[a-z0-9-]{2,40}-[0-9a-f]{12}$/.test(key);

/** Reads the product from wherever it lives. For our own keys the address has to be known already. */
export async function readFresh(key: string, url: string | null, shop?: Pick<Shop, 'id' | 'name'>): Promise<Product> {
  const history = FROM_HISTORY.exec(key);
  if (history) return readProduct(+history[1]!, +history[2]!);
  const id = key.slice(0, key.lastIndexOf('-')),
    known = shop ?? shopById(id);
  if (!url || !known) throw new Oops(404, { code: 'not-found', error: "We couldn't find that product." });
  return shopById(id)?.read === 'page' ? readPage(key, known, url) : readFeed(key, known, url);
}

/** Saves what we read, plus one price a day for shops that publish no history of their own. */
export function save(env: Bindings, product: Product): D1PreparedStatement[] {
  const keep = env.DB.prepare(
    `INSERT INTO products (key, url, data, price, checked_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (key) DO UPDATE SET data = excluded.data, price = excluded.price, checked_at = excluded.checked_at, failures = 0`,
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

interface Day {
  day: number;
  price: number;
}

/** The product as pages need it: from our copy if that's recent, from the source if not, and from an old copy if the source is down. */
export async function getProduct(
  env: Bindings,
  key: string,
  first?: { url: string; shop: Pick<Shop, 'id' | 'name'> },
): Promise<ProductView> {
  if (!isKey(key)) throw new Oops(404, { code: 'not-found', error: "We couldn't find that product." });
  const [products, prices] = await env.DB.batch<Row | Day>([
      env.DB.prepare('SELECT key, url, data, price, checked_at FROM products WHERE key = ?').bind(key),
      env.DB.prepare('SELECT day, price FROM prices WHERE key = ? AND day > ? ORDER BY day').bind(key, today() - 400),
    ]),
    row = products!.results[0] as Row | undefined,
    seen = new Map((prices!.results as Day[]).map(({ day, price }) => [day, price]));
  let product = row ? (JSON.parse(row.data) as Product) : null,
    stale = false;
  if (!product || !row || Date.now() - row.checked_at > FRESH) {
    try {
      const fresh = await readFresh(
        key,
        row?.url ?? first?.url ?? null,
        product ? { id: product.shop, name: product.shopName } : first?.shop,
      );
      await env.DB.batch(save(env, fresh));
      product = fresh;
    } catch (error) {
      if (!product) throw error;
      stale = true;
    }
  }
  if (product.source === 'shop') {
    seen.set(today(product.checkedAt), product.price); // a reading made just now isn't in what we fetched
    const days = [...seen].sort(([a], [b]) => a - b);
    product = {
      ...product,
      history: extend(
        [],
        days.map(([day, price]): Stretch => [day, day, price]),
      ),
    };
  }
  // The answer goes by the source's own record. Only the picture is brought up to the day of our reading
  return {
    product: { ...product, history: withReading(product.history, product.price, today(product.checkedAt)) },
    verdict: judge(product),
    stale,
  };
}
