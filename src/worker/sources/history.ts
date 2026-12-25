import { env } from 'cloudflare:workers';
import { parseDay, tidy } from '../../shared/days';
import { cleanName } from '../../shared/names';
import { isUsed, sameProduct } from '../../shared/same';
import { shopForPos } from '../../shared/shops';
import type { Coupon, Festival, Hit, Offer, Product, Stretch } from '../../shared/types';
import { type Bindings, Oops } from '../env';
import { keepFor } from './body';
import { pageFields } from './literal';

/** The public site that old prices are read from. Its address is a setting, see .dev.vars.example. */
const home = (): string => (env as unknown as Bindings).HISTORY_URL ?? '';
type Any = any;
const num = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v.replace(/[,₹\s]/g, '')) : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
export const safeUrl = (v: unknown): string => {
  try {
    const u = new URL(text(v));
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};
/** The source signs some shop links with its own name, as a word the shop ignores. Any other word opens the same product. */
export function shopUrl(v: unknown): string {
  const link = safeUrl(v);
  if (!link || !home()) return link;
  const source = new URL(home()).hostname,
    u = new URL(link);
  u.pathname = u.pathname
    .split('/')
    .map((word) => (word.length > 4 && source.includes(word.toLowerCase()) ? 'item' : word))
    .join('/');
  return u.href;
}

/** The source said no, which isn't the same as being down. See rest.ts. */
export class Refused extends Oops {}

async function page(path: string, ttl = 300): Promise<Response> {
  if (!home())
    throw new Oops(503, {
      code: 'busy',
      error: 'This copy of PricePrawl has no source of old prices. See its README.',
    });
  let r: Response;
  try {
    r = await fetch(home() + path, {
      headers: { accept: 'text/html,application/json' },
      signal: AbortSignal.timeout(14_000),
      cf: keepFor(ttl),
    } as RequestInit);
  } catch {
    throw new Oops(503, { code: 'busy', error: 'The price source took too long to answer. Try again in a minute.' });
  }
  if (r.status === 404) throw new Oops(404, { code: 'not-found', error: "We couldn't find that product." });
  if (r.status === 403 || r.status === 429) {
    console.warn('price history refused', r.status, r.headers.get('cf-mitigated') ?? '', path.slice(0, 80));
    throw new Refused(503, { code: 'busy', error: 'The price source is busy right now. Try again in a minute.' });
  }
  if (!r.ok) {
    console.warn('price history', r.status, path.slice(0, 80));
    throw new Oops(503, { code: 'busy', error: 'The price source is busy right now. Try again in a minute.' });
  }
  return r;
}
async function fields(path: string, names: string[], ttl?: number): Promise<Record<string, Any>> {
  const html = await (await page(path, ttl)).text();
  let d: Record<string, Any> | null;
  try {
    d = pageFields(html, names);
  } catch (e) {
    console.error('the price history pages changed', path.slice(0, 80), String(e));
    d = null;
  }
  if (!d) throw new Oops(503, { code: 'busy', error: 'The price source is busy right now. Try again in a minute.' });
  return d;
}

export interface FoundItem {
  pos: number;
  ip: number;
  pid: string;
  link: string;
  name: string;
  image: string;
  price: number;
  /** How many people look at it. */ fame: number;
  /** The source's number for what kind of thing it is. */ sort: number;
}
export async function searchItems(q: string, pos?: number): Promise<FoundItem[]> {
  const d = await fields(
    `/search?product=${encodeURIComponent(q.slice(0, 160).toWellFormed())}${pos ? `&pos=${pos}` : ''}`,
    ['SearchProductsList'],
    900,
  );
  return (Array.isArray(d['SearchProductsList']) ? (d['SearchProductsList'] as Any[]) : [])
    .map((x) => ({
      pos: num(x?.pos),
      ip: num(x?.internalPid),
      pid: String(x?.pid ?? ''),
      link: text(x?.link),
      name: cleanName(text(x?.prod)),
      image: safeUrl(x?.image),
      price: Math.round(num(x?.price)),
      fame: num(x?.popularity),
      sort: num(x?.ln),
    }))
    .filter((x) => x.pos && x.ip && x.name);
}
export const asHit = (x: FoundItem): Hit | null => {
  const s = shopForPos(x.pos);
  return s && x.price > 0
    ? { key: `${x.pos}-${x.ip}`, name: x.name, image: x.image, price: x.price, shop: s.id, shopName: s.name }
    : null;
};

/** Last resort when a pasted link isn't in the search results: ask by the shop's own product number. The answer is remembered, so each product is asked for once. */
export async function byShopId(pos: number, pid: string): Promise<number | null> {
  try {
    const d = (await (await page(`/api/productData?pos=${pos}&pid=${encodeURIComponent(pid)}`, 86_400)).json()) as Any;
    return num(d?.data?.internalPid) || null;
  } catch (e) {
    if (e instanceof Oops && e.status === 503) throw e; // being down doesn't mean the product is unknown
    return null;
  }
}

export async function readProduct(pos: number, ip: number): Promise<Product> {
  const d = await fields(`/x-price-in-india-${pos}-${ip}`, [
    'productData',
    'predictedData',
    'dealsData',
    'saleInfoConfig',
    'coupons',
  ]);
  const p = d['productData'] as Any,
    shop = shopForPos(pos);
  if (!p || !text(p.name) || !shop) throw new Oops(404, { code: 'not-found', error: "We couldn't find that product." });
  const history = tidy(
    ((d['predictedData']?.history ?? []) as Any[]).flatMap((h): Stretch[] => {
      const a = parseDay(text(h?.from)),
        b = parseDay(text(h?.to));
      return a === null || b === null ? [] : [[a, b, num(h.price)]];
    }),
  );
  const price = Math.round(num(p.cur_price)) || history.at(-1)?.[2] || 0;
  if (!price) throw new Oops(404, { code: 'not-found', error: "We couldn't find a price for that product." });
  const offers = worthKeeping(
    price,
    ((d['dealsData']?.dealsList ?? []) as Any[])
      .map((o): Offer => ({
        shop: shopForPos(num(o?.pos ?? o?.position))?.name ?? text(o?.site_name).replace(/^www\./i, ''),
        name: cleanName(text(o?.prod)),
        price: Math.round(num(o?.price)),
        url: shopUrl(o?.link),
        known: !!shopForPos(num(o?.pos ?? o?.position)),
        used: !!o?.refurbished_flag || isUsed(`${text(o?.link)} ${text(o?.prod)}`),
        same: sameProduct(text(p.name), text(o?.prod)),
      }))
      .filter((o) => o.shop && o.price > 0 && o.url),
  );
  const festivals = ((d['saleInfoConfig']?.[pos] ?? []) as Any[]).flatMap((s): Festival[] => {
    const a = parseDay(text(s?.from)),
      b = parseDay(text(s?.to));
    return a === null || b === null
      ? []
      : [
          {
            name: text(s?.titleFull || s?.title)
              .replace(/^[A-Z][\w ]*?'s /, '')
              .replace(/ Price$/i, ''),
            from: a,
            to: b,
          },
        ];
  });
  const now = Date.now(),
    coupons = ((d['coupons'] ?? []) as Any[])
      .map((c): Coupon => {
        const e = Date.parse(text(c?.valid_till));
        return {
          code: text(c?.code),
          title: text(c?.title_new || c?.desc).slice(0, 120),
          ends: Number.isNaN(e) ? null : e,
        };
      })
      .filter(
        (c) =>
          /^[A-Z0-9_-]{3,24}$/i.test(c.code) &&
          c.title &&
          (c.ends === null || c.ends > now) &&
          !/flight|hotel|bus |cab |travel/i.test(c.title),
      )
      .slice(0, 4);
  const images = [
    ...new Set([p.image, ...((p.thumbnailImages ?? []) as unknown[])].map(safeUrl).filter(Boolean)),
  ].slice(0, 5);
  return {
    key: `${pos}-${ip}`,
    name: cleanName(text(p.name)),
    shop: shop.id,
    shopName: shop.name,
    url: shopLink(pos, text(p.pid), shopUrl(p.link)),
    image: images[0] ?? '',
    images,
    price,
    mrp: num(p.mrpFloat ?? p.mrp) > price ? Math.round(num(p.mrpFloat ?? p.mrp)) : null,
    inStock: num(p.inStock) !== 0,
    rating: stars(p.rating),
    ratings: num(p.ratingCount) > 0 ? num(p.ratingCount) : null,
    brand: text(p.brand) || null,
    history,
    offers,
    festivals,
    coupons,
    checkedAt: Date.now(),
    source: 'history',
  };
}
/** The source writes some links with placeholder words in them. These go to the same product, but read honestly. */
function shopLink(pos: number, pid: string, link: string): string {
  if (pos === 63 && /^[A-Z0-9]{10}$/.test(pid)) return `https://www.amazon.in/dp/${pid}`;
  if (pos === 111 && /^\d+$/.test(pid)) return `https://www.myntra.com/${pid}`;
  if (pos === 2 && /^[A-Z0-9]{16}$/.test(pid)) return `https://www.flipkart.com/product/p/itme?pid=${pid}`;
  return link;
}

/** The source writes -1 for things nobody has rated. */
const stars = (v: unknown): number | null => (num(v) > 0 && num(v) <= 5 ? num(v) : null);

/** Something the source itself says has dropped, against the average price it knows. */
export interface Listed extends Hit {
  list: string;
  usual: number;
  rating: number | null;
  ratings: number | null;
}
export async function dealLists(): Promise<Listed[]> {
  const d = (await (await page('/genericDeals/', 300)).json()) as Any;
  return ((d?.data ?? []) as Any[]).flatMap((g) =>
    ((g?.products ?? []) as Any[]).flatMap((p): Listed[] => {
      const s = shopForPos(num(p?.pos)),
        price = Math.round(num(p?.price));
      if (!s || !price || !num(p?.internalPID)) return [];
      return [
        {
          key: `${num(p.pos)}-${num(p.internalPID)}`,
          name: cleanName(text(p.prod)),
          image: safeUrl(p.image),
          price,
          shop: s.id,
          shopName: s.name,
          list: text(g?.id),
          usual: Math.round(num(p.avg)),
          rating: stars(p.rating),
          ratings: num(p.rating_count) > 0 ? num(p.rating_count) : null,
        },
      ];
    }),
  );
}

/** Some products come with hundreds of loose matches. The cheapest real ones and a few lookalikes are all anyone needs. */
export function worthKeeping(price: number, offers: Offer[]): Offer[] {
  const cheap = offers.filter((offer) => offer.price > price * 0.3).sort((a, b) => a.price - b.price);
  return [
    ...cheap.filter((offer) => offer.same && !offer.used).slice(0, 20),
    ...cheap.filter((offer) => offer.same && offer.used).slice(0, 6),
    ...cheap.filter((offer) => !offer.same && !offer.used).slice(0, 8),
  ];
}
