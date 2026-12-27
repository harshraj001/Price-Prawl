import { isSite, linkIn, ownKey } from '../shared/links';
import { shopForHost } from '../shared/shops';
import type { Shop } from '../shared/types';
import { type Bindings, Oops } from './env';
import { plainLink } from './link';
import { isKey } from './products';
import { digest } from './secrets';
import { byShopId, type FoundItem, searchItems } from './sources/history';
import { feedHandle, sellsInRupees } from './sources/shop';

/** Addresses that only forward to the real one. */
const SHORT =
  /^(amzn\.(in|to|eu)|a\.co|fkrt\.(it|co|cc|site)|dl\.flipkart\.com|myntr\.(it|in)|ajiio\.(in|co)|nyk\.ae|bit\.ly|bitli\.in|tinyurl\.com|t\.co|cutt\.ly|app\.meesho\.com|app\.myntra\.com|ajio\.app\.link|mee\.so|goo\.gl|linkredirect\.in|bittli\.in|hypd\.store|wishlink\.com)$/;

/** Each shop's own product number, read from the address. */
const OWN_ID: Record<number, (url: URL) => string | null | undefined> = {
  63: (u) =>
    (
      /\/(?:dp|gp\/product|gp\/aw\/d|gp\/offer-listing|product)\/([A-Z0-9]{10})(?:[/?]|$)/i.exec(u.pathname)?.[1] ??
      u.searchParams.get('asin')
    )?.toUpperCase(),
  2: (u) => u.searchParams.get('pid')?.toUpperCase(),
  8702: (u) => u.searchParams.get('pid')?.toUpperCase(),
  111: (u) => /\/(\d{5,})(?:\/buy)?\/?$/.exec(u.pathname)?.[1],
  2191: (u) => /\/p\/(\w+)/.exec(u.pathname)?.[1],
  1830: nykaaId,
  8957: nykaaId,
  6068: (u) => /\/p\/(\d+)/.exec(u.pathname)?.[1],
  7376: (u) => /\/p\/([a-z0-9]+)/i.exec(u.pathname)?.[1]?.toLowerCase(),
  2265: (u) => /\/(\d{5,})\/product-detail/.exec(u.pathname)?.[1],
  2190: (u) => /\/p-(mp\d+)/i.exec(u.pathname)?.[1]?.toLowerCase(),
  6607: (u) => /\/product\/([^/]+)/.exec(u.pathname)?.[1],
  7903: (u) => {
    const id = /-p(\d{8})\.html/.exec(u.pathname)?.[1];
    return id && (u.searchParams.get('v1') ? `p${id}~${u.searchParams.get('v1')}` : `p${id}`);
  },
  4492: (u) => /\/([a-z0-9]+)\.html/i.exec(u.pathname)?.[1]?.toLowerCase(),
};
function nykaaId(u: URL): string | undefined {
  const id = /\/p\/(\d+)/.exec(u.pathname)?.[1],
    sku = u.searchParams.get('skuId');
  return id && (sku ? `${id}~${sku}` : id);
}
/** How most shops address a product, for pages whose number isn't where we look for it. */
const PRODUCT_PAGE = /\/(?:p|products?)\//i;
export const ownId = (shop: Shop, url: URL): string | null => OWN_ID[shop.pos]?.(url) || null;

/** The part of an address that reads like a product name. A single word is more often "search", "watch" or "dp". */
export function wordsIn(url: URL): string {
  const parts = url.pathname
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part).replace(/\.html?$/, '');
      } catch {
        return part;
      }
    });
  const longest = parts.sort((a, b) => b.split(/[-_ ]/).length - a.split(/[-_ ]/).length)[0] ?? '';
  const words = longest
    .replace(/[-_+]+/g, ' ')
    .split(' ')
    .filter((word) => word && !/^[a-z]*\d{5,}[a-z0-9]*$/i.test(word));
  return words.length > 1 ? words.slice(0, 12).join(' ') : '';
}

/** What someone was looking for, when the address isn't a product's. */
function searchIn(url: URL): string {
  for (const name of ['k', 'q', 'query', 'text']) {
    const words = url.searchParams.get(name)?.trim();
    if (words && !words.includes('://')) return words.slice(0, 80);
  }
  return wordsIn(url);
}

/** Whether a search result is the very product in the link, not just something like it. */
export function isSame(item: FoundItem, id: string | null, url: URL): boolean {
  const pid = item.pid.toLowerCase(),
    want = id?.toLowerCase();
  if (want && (pid === want || pid.split('~')[0] === want)) return true;
  try {
    return (
      plainLink(new URL(item.link.replace(/^http:/, 'https:')))
        .toLowerCase()
        .split('?')[0] === plainLink(url).toLowerCase().split('?')[0] && !want
    );
  } catch {
    return false;
  }
}

async function follow(url: URL): Promise<URL> {
  let current = url;
  for (let hop = 0; hop < 5 && SHORT.test(current.hostname.replace(/^www\./, '')); hop++) {
    let next: URL | null = null;
    try {
      const answer = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
      await answer.body?.cancel();
      const to = answer.headers.get('location');
      if (to) next = realAddress(new URL(to, current));
    } catch {
      /* handled below */
    }
    if (!next || !isSite(next))
      throw new Oops(404, {
        code: 'not-found',
        error: "That short link doesn't open. Open it in your browser and copy the full address from there.",
      });
    current = next;
    current.protocol = 'https:';
  }
  return current;
}
/** Some shorteners wrap the real address inside their own. */
function realAddress(url: URL): URL {
  const inside = url.searchParams.get('url') ?? url.searchParams.get('dl') ?? url.searchParams.get('link');
  return inside && /^https?:\/\//.test(inside) && !shopForHost(url.hostname) ? new URL(inside) : url;
}
/**
 * Shops that publish their products show each one at many addresses: in every collection, in other languages, as data.
 * This is the one they share, and the one brands.ts uses. Only the size stays, because it can have a price of its own.
 */
function feedPage(url: URL): URL | null {
  let handle = feedHandle(url);
  if (!handle) return null;
  try {
    handle = decodeURIComponent(handle);
  } catch {
    /* it's fine the way it is */
  }
  const page = new URL(`https://${url.hostname}/products/${encodeURIComponent(handle.toLowerCase().toWellFormed())}`),
    size = url.searchParams.get('variant');
  if (size) page.searchParams.set('variant', size);
  return page;
}
const keyFor = async (shop: string, page: URL): Promise<string> =>
  `${shop}-${(await digest(plainLink(page).slice(0, 600))).slice(0, 12)}`;
/** Until this address was the one they share, every link had a key of its own. If only that one has prices, it's the better one. */
async function feedKey(env: Bindings, shop: string, page: URL, url: URL): Promise<string> {
  const [key, old] = await Promise.all([keyFor(shop, page), keyFor(shop, url)]);
  if (key === old) return key;
  const { results } = await env.DB.prepare('SELECT key FROM products WHERE key IN (?, ?)')
    .bind(key, old)
    .all<{ key: string }>();
  return results.length === 1 ? results[0]!.key : key;
}

export interface Found {
  key: string;
  shop?: Pick<Shop, 'id' | 'name'>;
  url?: string;
}

/** Turns a pasted link into one of our product keys. */
export async function find(env: Bindings, text: string): Promise<Found> {
  const pasted = linkIn(text);
  if (!pasted) throw new Oops(400, { code: 'not-a-link', error: "That doesn't look like a link." });
  const home = new URL(env.ORIGIN).hostname;
  if (pasted.hostname === home) {
    const key = ownKey(pasted, home);
    if (key && isKey(key)) return { key };
    throw new Oops(404, {
      code: 'not-a-product',
      error: "That's a page of ours, but not a product. Paste a link from a shop.",
    });
  }
  const url = await follow(pasted),
    shop = shopForHost(url.hostname),
    page = !shop || shop.read === 'feed' ? feedPage(url) : null,
    link = plainLink(url).slice(0, 600);
  const known = await env.DB.prepare('SELECT key FROM links WHERE link = ?').bind(link).first<{ key: string }>();
  if (known) return { key: known.key };
  const remember = async (key: string) => {
    await env.DB.prepare('INSERT INTO links (link, key, found_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(link, key, Date.now())
      .run();
  };

  if (!shop) {
    // A shop we've never heard of still works if it publishes product data and sells in rupees
    const name = url.hostname.replace(/^www\./, '').slice(0, 60);
    if (!page || !(await sellsInRupees(page.origin)))
      throw new Oops(404, {
        code: 'unknown-shop',
        error: "Prawl doesn't know that shop yet.",
        shop: name,
        words: searchIn(url),
      });
    return {
      key: await feedKey(env, 'web', page, url),
      shop: { id: 'web', name }, // its address, because anyone can call their shop Amazon
      url: page.href,
    };
  }

  const id = ownId(shop, url),
    words = wordsIn(url);
  if (page) return { key: await feedKey(env, shop.id, page, url), shop, url: page.href.slice(0, 900) };
  if (shop.read === 'page' && !shop.history && url.pathname.length > 2)
    return { key: await keyFor(shop.id, url), shop, url: url.href.split('#')[0]!.slice(0, 900) };
  if (!id && (!words || (OWN_ID[shop.pos] && !PRODUCT_PAGE.test(url.pathname))))
    throw new Oops(404, {
      code: 'not-a-product',
      error: `${
        url.pathname === '/'
          ? `That's the front page of ${shop.name}.`
          : `That link goes to ${shop.name}, but not to a product.`
      } Open the product and copy its link.`,
      shop: shop.name,
      words: searchIn(url),
    });

  let key: string | null = null;
  if (words) {
    const same = (await searchItems(words, shop.pos)).find((item) => item.pos === shop.pos && isSame(item, id, url));
    if (same) key = `${same.pos}-${same.ip}`;
  }
  if (!key && id) {
    const ip = await byShopId(shop.pos, id);
    if (ip) key = `${shop.pos}-${ip}`;
  }
  if (!key)
    throw new Oops(404, {
      code: 'not-found',
      error: shop.history
        ? `Nobody has recorded that ${shop.name} product yet.`
        : `Prawl can't read prices at ${shop.name} yet.`,
      shop: shop.name,
      words,
    });
  await remember(key);
  return { key };
}
