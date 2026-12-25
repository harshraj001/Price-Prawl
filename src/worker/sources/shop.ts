import { today } from '../../shared/days';
import { cleanName } from '../../shared/names';
import type { Product, Shop } from '../../shared/types';
import { Oops } from '../env';
import { plainLink } from '../link';
import { digest } from '../secrets';
import { jsonUpTo, keepFor, upTo } from './body';
import { safeUrl } from './history';

type Any = any;
const HEAD = {
  accept: 'text/html,application/json;q=0.9',
  'accept-language': 'en-IN,en;q=0.9',
  'user-agent': 'Mozilla/5.0 (compatible; price-check/1.0)',
  // Some shops ask more from visitors abroad, and our server can be anywhere
  cookie: 'localization=IN; cart_currency=INR',
};
/** Far more than any real product needs. */
const LONGEST_DATA = 1_500_000,
  LONGEST_PAGE = 4_000_000,
  LONGEST_ADDRESS = 1000;
const money = (v: unknown): number => {
  const n = Number(
    String(v ?? '')
      .replace(/[,₹\s]/g, '')
      .replace(/^Rs\.?/i, ''),
  );
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const abs = (v: unknown, base: string): string => {
  try {
    const url = safeUrl(new URL(String(v), base).href);
    return url.length <= LONGEST_ADDRESS ? url : '';
  } catch {
    return '';
  }
};
/** Fetches a shop page, following redirects only while they stay on the same shop. */
async function open(url: string, allowed: (host: string) => boolean): Promise<Response> {
  let u = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    if (u.protocol !== 'https:' || u.port || !allowed(u.hostname))
      throw new Oops(404, { code: 'not-a-product', error: "That link doesn't lead to a product page." });
    let r: Response;
    try {
      r = await fetch(u, {
        headers: HEAD,
        redirect: 'manual',
        signal: AbortSignal.timeout(12_000),
        cf: keepFor(300),
      } as RequestInit);
    } catch {
      throw new Oops(503, { code: 'busy', error: 'That shop took too long to answer. Try again in a minute.' });
    }
    const to = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && to) {
      await r.body?.cancel();
      u = new URL(to, u);
      continue;
    }
    if (r.status === 404 || r.status === 410)
      throw new Oops(404, { code: 'not-found', error: 'That shop says this product no longer exists.' });
    if (!r.ok) {
      console.warn('shop refused', r.status, u.hostname);
      throw new Oops(503, { code: 'busy', error: "That shop isn't letting us read its prices right now." });
    }
    return r;
  }
  throw new Oops(404, { code: 'not-a-product', error: "That link doesn't lead to a product page." });
}
const make = (
  key: string,
  shop: Pick<Shop, 'id' | 'name'>,
  url: string,
  o: {
    name: string;
    image: string;
    images?: string[];
    price: number;
    mrp?: number;
    inStock?: boolean;
    brand?: string | null;
    rating?: number | null;
    ratings?: number | null;
  },
): Product => ({
  key,
  name: cleanName(o.name),
  shop: shop.id,
  shopName: shop.name,
  url,
  image: o.image,
  images: o.images?.length ? o.images.slice(0, 5) : o.image ? [o.image] : [],
  price: o.price,
  mrp: o.mrp && o.mrp > o.price ? o.mrp : null,
  inStock: o.inStock ?? true,
  rating: o.rating ?? null,
  ratings: o.ratings ?? null,
  brand: typeof o.brand === 'string' ? o.brand.trim().slice(0, 80) || null : null,
  history: [[today(), today(), o.price]],
  offers: [],
  festivals: [],
  coupons: [],
  checkedAt: Date.now(),
  source: 'shop',
});

/** Shops built on Shopify publish each product as data. */
export const feedHandle = (u: URL): string | null =>
  /\/products\/([^/?#]+)/.exec(u.pathname)?.[1]?.replace(/\.(js|json)$/, '') ?? null;
export async function readFeed(key: string, shop: Pick<Shop, 'id' | 'name'>, url: string): Promise<Product> {
  const u = new URL(url),
    h = feedHandle(u);
  if (!h) throw new Oops(404, { code: 'not-a-product', error: "That link doesn't lead to a product page." });
  const r = await open(`${u.origin}/products/${h}.js`, (x) => sameSite(x, u.hostname));
  let d: Any;
  try {
    d = await jsonUpTo(r, LONGEST_DATA);
  } catch {
    throw new Oops(503, { code: 'busy', error: "That shop isn't letting us read its prices right now." });
  }
  const want = u.searchParams.get('variant'),
    all = Array.isArray(d?.variants) ? (d.variants as Any[]) : [],
    chosen = all.find((x) => String(x?.id) === want),
    // The product's own price is that of its cheapest size, even when that one is sold out
    v = chosen ?? all.filter((x) => x?.available && x.price > 0).sort((a, b) => a.price - b.price)[0],
    price = Math.round(Number(v?.price ?? d?.price) / 100);
  if (!price || !d?.title)
    throw new Oops(404, { code: 'not-found', error: "We couldn't find a price for that product." });
  const images = ((d.images ?? []) as unknown[]).map((x) => abs(x, u.origin)).filter(Boolean);
  return make(key, shop, url, {
    name: chosen?.title && chosen.title !== 'Default Title' ? `${d.title}, ${chosen.title}` : String(d.title),
    image: abs(chosen?.featured_image?.src ?? d.featured_image ?? images[0], u.origin),
    images,
    price,
    mrp: Math.round(Number(v?.compare_at_price ?? d.compare_at_price) / 100),
    inStock: !!(v?.available ?? d.available),
    brand: d.vendor ?? null,
  });
}
/** The first products of a list the shop keeps, such as its best sellers. The prices are those `readFeed` would find. */
export async function readBestSellers(shop: Shop, list: string, most: number): Promise<Product[]> {
  const origin = `https://${shop.hosts[0]}`,
    r = await open(
      `${origin}${list && `/collections/${list}`}/products.json?limit=${most}`,
      (x) =>
        // Some of these are answered from the shop's address at Shopify itself
        sameSite(x, shop.hosts[0]!) || x.endsWith('.myshopify.com'),
    ),
    d = (await jsonUpTo(r, LONGEST_DATA)) as Any,
    all = await Promise.all(
      ((Array.isArray(d?.products) ? d.products : []) as Any[]).map(async (p): Promise<Product | null> => {
        const v = ((p?.variants ?? []) as Any[])
            .filter((x) => x?.available && Number(x.price) > 0)
            .sort((a, b) => a.price - b.price)[0],
          url = `${origin}/products/${encodeURIComponent(String(p?.handle ?? ''))}`,
          title = String(p?.title ?? '').trim(),
          images = ((p?.images ?? []) as Any[]).map((x) => abs(x?.src, origin)).filter(Boolean);
        if (!v || !p.handle || !title) return null;
        return make(`${shop.id}-${(await digest(plainLink(new URL(url)))).slice(0, 12)}`, shop, url, {
          // "Rockerz 450" means nothing without the brand
          name: title.toLowerCase().includes(shop.name.toLowerCase().split(' ')[0]!) ? title : `${shop.name} ${title}`,
          image: images[0] ?? '',
          images,
          price: money(v.price),
          mrp: money(v.compare_at_price),
          brand: p.vendor ?? null,
        });
      }),
    );
  return all.filter((p) => p !== null);
}
/** A Shopify shop we don't know yet still counts, as long as it sells in rupees. */
export async function sellsInRupees(origin: string): Promise<boolean> {
  try {
    const u = new URL(origin),
      r = await open(`${u.origin}/meta.json`, (x) => sameSite(x, u.hostname));
    return ((await jsonUpTo(r, LONGEST_DATA)) as Any)?.currency === 'INR';
  } catch {
    return false;
  }
}

/** Most other shops describe their product inside the page, the way search engines ask for it. */
export async function readPage(key: string, shop: Pick<Shop, 'id' | 'name'>, url: string): Promise<Product> {
  const u = new URL(url),
    r = await open(url, (x) => sameSite(x, u.hostname));
  const blocks: string[] = [],
    meta: Record<string, string> = {};
  let cur = '';
  const pick = new HTMLRewriter()
    .on('script[type*="ld+json"]', {
      element() {
        cur = '';
      },
      text(t) {
        cur += t.text;
        if (t.lastInTextNode) {
          if (cur.length < 400_000) blocks.push(cur);
          cur = '';
        }
      },
    })
    .on('meta', {
      element(e) {
        const k = (
            e.getAttribute('property') ??
            e.getAttribute('name') ??
            e.getAttribute('itemprop') ??
            ''
          ).toLowerCase(),
          c = e.getAttribute('content');
        if (
          c &&
          /^(og:title|og:image|og:availability|product:availability|product:price|og:price|price$|pricecurrency)/.test(
            k,
          ) &&
          !meta[k]
        )
          meta[k] = c;
      },
    });
  // Prices are near the top, so whatever a very long page has after that isn't needed
  const answer = pick.transform(
    new Response(r.body?.pipeThrough(upTo(LONGEST_PAGE, 'stop')) ?? null, {
      headers: { 'content-type': r.headers.get('content-type') ?? 'text/html' },
    }),
  );
  await answer.body?.pipeTo(new WritableStream());
  const p = fromBlocks(blocks) ?? fromMeta(meta);
  if (!p) throw new Oops(404, { code: 'not-a-product', error: `We couldn't find a price on that ${shop.name} page.` });
  if (p.currency && p.currency !== 'INR')
    throw new Oops(404, { code: 'not-a-product', error: `That ${shop.name} page doesn't show a price in rupees.` });
  return make(key, shop, url, {
    ...p,
    name: p.name || meta['og:title'] || shop.name,
    image: abs(p.image || meta['og:image'], url),
    images: p.images.map((x) => abs(x, url)).filter(Boolean),
  });
}
interface Facts {
  name: string;
  image: string;
  images: string[];
  price: number;
  mrp: number;
  currency: string | null;
  inStock: boolean;
  brand: string | null;
  rating: number | null;
  ratings: number | null;
}
export function fromBlocks(blocks: string[]): Facts | null {
  const found: Facts[] = [];
  const look = (o: Any, d = 0): void => {
    if (!o || typeof o !== 'object' || d > 6) return;
    if (Array.isArray(o)) {
      for (const x of o.slice(0, 60)) look(x, d + 1);
      return;
    }
    if (/Product/.test(String(o['@type'])) && o.offers) {
      const f = pickOffer(o.offers);
      const price = money(f?.price ?? f?.lowPrice ?? asked(f)?.price);
      if (price) {
        const im = (Array.isArray(o.image) ? o.image : [o.image])
          .map((x: Any) => (typeof x === 'string' ? x : (x?.url ?? x?.contentUrl)))
          .filter(Boolean) as string[];
        found.push({
          name: String(o.name ?? ''),
          image: im[0] ?? '',
          images: im,
          price,
          mrp: money(crossedOut(f)?.price),
          currency: f?.priceCurrency ?? asked(f)?.priceCurrency ?? null,
          inStock: !GONE.test(String(f?.availability ?? '')),
          brand: typeof o.brand === 'string' ? o.brand : (o.brand?.name ?? null),
          rating: Number(o.aggregateRating?.ratingValue) || null,
          ratings: Number(o.aggregateRating?.ratingCount ?? o.aggregateRating?.reviewCount) || null,
        });
      }
    }
    for (const k in o) if (typeof o[k] === 'object') look(o[k], d + 1);
  };
  for (const b of blocks)
    try {
      look(JSON.parse(b.replace(/\p{Cc}+/gu, ' ').replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '')));
    } catch {
      /* one broken block shouldn't hide the others */
    }
  return found[0] ?? null;
}
const GONE = /out[-_ ]?of[-_ ]?stock|sold[-_ ]?out|discontinued/i;
/** A shop can state several prices for one offer. The crossed-out one is marked as such. */
const prices = (f: Any): Any[] => [f?.priceSpecification].flat().filter(Boolean),
  isCrossedOut = (x: Any) => /ListPrice|StrikethroughPrice|SRP|MSRP/i.test(String(x?.priceType ?? '')),
  asked = (f: Any): Any => prices(f).find((x) => !isCrossedOut(x)),
  crossedOut = (f: Any): Any => prices(f).find(isCrossedOut);
const pickOffer = (o: Any): Any => {
  if (!Array.isArray(o)) return o?.offers && !o.price && !o.lowPrice ? pickOffer(o.offers) : o;
  return o.find((x) => money(x?.price) && !GONE.test(String(x?.availability ?? ''))) ?? o[0];
};
export function fromMeta(m: Record<string, string>): Facts | null {
  const price = money(m['product:price:amount'] ?? m['og:price:amount'] ?? m['price']);
  return price
    ? {
        name: m['og:title'] ?? '',
        image: m['og:image'] ?? '',
        images: [],
        price,
        mrp: 0,
        currency: m['product:price:currency'] ?? m['og:price:currency'] ?? m['pricecurrency'] ?? null,
        inStock: !GONE.test(m['product:availability'] ?? m['og:availability'] ?? ''),
        brand: null,
        rating: null,
        ratings: null,
      }
    : null;
}
const root = (h: string): string => h.toLowerCase().replace(/^(www|m|in|shop|store)\./, '');
export const sameSite = (a: string, b: string): boolean => {
  const x = root(a),
    y = root(b);
  return x === y || x.endsWith('.' + y) || y.endsWith('.' + x);
};
