import { extend, today, withReading } from '../shared/days';
import { shopById } from '../shared/shops';
import type { Product, ProductView, Shop, Stretch } from '../shared/types';
import { isOld, judge } from '../shared/verdict';
import { type Bindings, Oops } from './env';
import { type Before, record } from './record';
import { readProduct } from './sources/history';
import { readFeed, readPage } from './sources/shop';

interface Row extends Before {
  url: string;
  data: string;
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
      env.DB.prepare('SELECT url, data, price, doubt, doubt_at, checked_at FROM products WHERE key = ?').bind(key),
      env.DB.prepare('SELECT day, price FROM prices WHERE key = ? AND day > ? ORDER BY day').bind(key, today() - 400),
    ]),
    row = products!.results[0] as Row | undefined,
    seen = new Map((prices!.results as Day[]).map(({ day, price }) => [day, price]));
  let product = row ? (JSON.parse(row.data) as Product) : null,
    stale = false,
    doubted = false;
  if (!product || !row || Date.now() - row.checked_at > FRESH) {
    try {
      const fresh = await readFresh(
        key,
        row?.url ?? first?.url ?? null,
        product ? { id: product.shop, name: product.shopName } : first?.shop,
      );
      const saved = await record(env, fresh, row ?? null).catch((error: unknown) => {
        if (first) throw error; // without this, nothing remembers where the product lives
        console.error('not saved', key, error);
      });
      doubted = saved?.believed === false;
      product = fresh;
    } catch (error) {
      if (!product) throw error;
      stale = true;
    }
  }
  if (product.source === 'shop') {
    if (!doubted) seen.set(today(product.checkedAt), product.price); // a reading made just now isn't in what we fetched
    const days = [...seen].sort(([a], [b]) => a - b);
    product = {
      ...product,
      history: extend(
        [],
        days.map(([day, price]): Stretch => [day, day, price]),
      ),
    };
  }
  // Our reading fills in the days since the source's last one, but doesn't make an old record any newer.
  // A price we don't believe yet stays out of it, or it would be the lowest one
  const now = today(),
    last = product.history.at(-1)?.[1] ?? null,
    whole =
      doubted || isOld(last, now)
        ? product
        : { ...product, history: withReading(product.history, product.price, today(product.checkedAt)) },
    verdict = judge(whole, now, last);
  return { product: whole, verdict: doubted ? { ...verdict, answer: 'unsure' } : verdict, stale, doubted };
}
