import { today } from '../shared/days';
import { shopById } from '../shared/shops';
import type { Product, Sale, Shop } from '../shared/types';
import type { Bindings } from './env';
import { readNote, writeNote } from './notes';
import { readBestSellers } from './sources/shop';

/** Where each brand's shop lists its best sellers. Shops without such a list show whatever they put first. */
const LISTS: [list: string, shops: string][] = [
  [
    'best-sellers',
    'bananaclub boat bonkers-corner chkokko fitspire heads-up-for-tails jivisa lifelong mokobara nobero plum veirdo vero-moda winston',
  ],
  [
    'bestsellers',
    'babygo blissclub boult-audio clarks foxtale jack-and-jones levis mcaffeine only the-derma-co united-colors-of-benetton w-for-woman wishful wrogn',
  ],
  ['best-seller', 'aurelia birkenstock bombay-shaving-company chumbak crossword libas supertails'],
  ['best-selling', 'campus-shoes monte-carlo'],
  ['best-selling-products', 'deodap inkarto'],
  ['bestseller', 'longway urban-monkey'],
  ['trending', 'zebronics'],
  [
    '',
    'ambrane blackberrys elleven hammer headphone-zone jockey portronics posterized rare-rabbit redtape swiss-military-audio tecsox the-sleep-company',
  ],
];
/** These describe each product in a hundred thousand letters, so fewer fit in one run. */
const FEWER: Record<string, number> = { blissclub: 4, nobero: 12, birkenstock: 20 };
export const BRANDS = LISTS.flatMap(([list, shops]) => shops.split(' ').map((id) => ({ id, list }))).sort((a, b) =>
  a.id < b.id ? -1 : 1,
);

const LEAST_OFF = 8,
  MOST = 480,
  TOO_OLD = 36 * 3_600_000,
  LEAVE_ALONE = 6 * 3_600_000,
  /** With this many days of our own we can tell what something normally costs. */
  ENOUGH = 30;

/** A best seller that costs less than the brand's own printed price. That says little, so it is never called a drop. */
export function asSale(product: Product, group: string, highest: number | null): Sale | null {
  const { key, name, image, price, shop, shopName, mrp, checkedAt } = product;
  if (!product.inStock || !image || !mrp || price < 49) return null;
  const off = Math.round((1 - price / mrp) * 100);
  if (off < LEAST_OFF || off > 95) return null;
  return {
    key,
    name: name.slice(0, 140),
    image,
    price,
    shop,
    shopName,
    printed: mrp,
    off,
    group,
    was: highest && highest > price * 1.03 ? highest : null,
    best: SELLS_BEST.has(shop),
    checkedAt,
  };
}

/** The shops that say themselves what sells best. The others show what they like. */
const SELLS_BEST = new Set(BRANDS.filter(({ list }) => list.startsWith('best')).map(({ id }) => id));

const groupOf = ({ kind }: Shop): string => kind[0]!.toUpperCase() + kind.slice(1);

/** Reads one brand's best sellers: writes down today's prices, and which of them are reduced. */
export async function visitBrand(env: Bindings, turn: number): Promise<string> {
  const { id, list } = BRANDS[turn % BRANDS.length]!,
    shop = shopById(id)!,
    products = await readBestSellers(shop, list, FEWER[id] ?? 30).catch((error: unknown) => {
      console.warn('brand skipped', id, String(error));
      return null;
    });
  if (!products) return `${id} didn't answer`; // their trouble, not ours
  const now = Date.now(),
    day = today(now);
  const { results } = await env.DB.prepare(
      `SELECT key, COUNT(*) AS days, MAX(price) AS highest, AVG(price) AS usual FROM prices
       WHERE key IN (SELECT value FROM json_each(?1)) AND day > ?2 GROUP BY key`,
    )
      .bind(JSON.stringify(products.map(({ key }) => key)), day - 180)
      .all<{ key: string; days: number; highest: number; usual: number }>(),
    known = new Map(results.map((row) => [row.key, row])),
    group = groupOf(shop),
    sales = products.flatMap((product, place) => {
      const sale = asSale(product, group, known.get(product.key)?.highest ?? null);
      return sale ? [{ key: sale.key, place, sale }] : [];
    }),
    // Our own record is long enough to judge these like anything else
    drops = products.filter(({ key, price }) => {
      const own = known.get(key);
      return own && own.days >= ENOUGH && price < own.usual * 0.95;
    });
  await env.DB.batch([
    // One that's already there may be tracked by someone. Then its price goes through record.ts, which tells them
    env.DB.prepare(
      `INSERT INTO products (key, url, data, price, checked_at)
       SELECT value ->> 'key', value ->> 'url', value, value ->> 'price', ?2 FROM json_each(?1) WHERE true ON CONFLICT DO NOTHING`,
    ).bind(JSON.stringify(products.map((product) => ({ ...product, history: [] }))), now),
    env.DB.prepare(
      `INSERT INTO prices (key, day, price) SELECT value ->> 'key', ?2, value ->> 'price' FROM json_each(?1) WHERE true
       ON CONFLICT DO UPDATE SET price = excluded.price`,
    ).bind(JSON.stringify(products.map(({ key, price }) => ({ key, price }))), day),
    env.DB.prepare('DELETE FROM sales WHERE shop = ?').bind(id),
    env.DB.prepare(
      `INSERT INTO sales (key, shop, place, sale, seen_at) SELECT value ->> 'key', ?2, value ->> 'place', value -> 'sale', ?3 FROM json_each(?1)`,
    ).bind(JSON.stringify(sales), id, now),
    env.DB.prepare(
      `INSERT INTO finds (key, kind, listed, due) SELECT value, 'Brand shops', ?2, 0 FROM json_each(?1) WHERE true
       ON CONFLICT (key) DO UPDATE SET listed = excluded.listed`,
    ).bind(JSON.stringify(drops.map(({ key }) => key)), now),
  ]);
  return `${id}: ${sales.length} of ${products.length}`;
}

/** Visits the brand we haven't looked at for longest. Each is left alone for a few hours, however many turns there are. */
export async function visitNext(env: Bindings, now = Date.now()): Promise<string> {
  const seen = (await readNote<Record<string, number>>(env, 'brands'))?.value ?? {},
    at = (turn: number) => seen[BRANDS[turn]!.id] ?? 0,
    turn = [...BRANDS.keys()].reduce((oldest, one) => (at(one) < at(oldest) ? one : oldest), 0);
  if (at(turn) > now - LEAVE_ALONE) return 'all brands visited';
  // Written down first, so one that doesn't answer isn't asked again every minute
  await writeNote(env, 'brands', { ...seen, [BRANDS[turn]!.id]: now });
  return visitBrand(env, turn);
}

/** The brands in another order each day, or the page would open with the same ones forever. Those with a real list of best sellers go first. */
export function lineUp(day: number): string[] {
  const draw = (id: string) =>
    [...`${day} ${id}`].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 16_777_619) >>> 0, 2_166_136_261);
  return BRANDS.map(({ id }) => ({ id, best: SELLS_BEST.has(id), place: draw(id) }))
    .sort((a, b) => Number(b.best) - Number(a.best) || a.place - b.place)
    .map(({ id }) => id);
}
/** Each brand's best seller first, then everyone's second, so no shop fills the page. */
export async function publishSales(env: Bindings): Promise<number> {
  const { results } = await env.DB.prepare(
      `SELECT sale FROM sales JOIN json_each(?1) line ON line.value = sales.shop
       WHERE seen_at > ?2 ORDER BY place, line.key LIMIT ?3`,
    )
      .bind(JSON.stringify(lineUp(today())), Date.now() - TOO_OLD, MOST)
      .all<{ sale: string }>(),
    seen = new Set<string>(),
    sales = results
      .map(({ sale }) => JSON.parse(sale) as Sale)
      // The same thing in five colours, each with a page of its own
      .filter(({ shop, price, name }) => {
        const id = [shop, price, name].join('|');
        return !seen.has(id) && seen.add(id);
      })
      // Said again here, so those from before a change have it too
      .map((sale): Sale => ({ ...sale, group: groupOf(shopById(sale.shop)!), best: SELLS_BEST.has(sale.shop) }));
  await writeNote(env, 'sales', sales);
  return sales.length;
}
export async function getSales(env: Bindings): Promise<{ sales: Sale[]; at: number }> {
  const note = await readNote<Sale[]>(env, 'sales');
  return { sales: note?.value ?? [], at: note?.at ?? 0 };
}
