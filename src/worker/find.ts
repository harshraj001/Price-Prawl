import { shopForHost } from '../shared/shops';
import type { Shop } from '../shared/types';
import { type Bindings, Oops } from './env';
import { digest } from './secrets';
import { byShopId, type FoundItem, searchItems } from './sources/buyhatke';
import { feedHandle, sellsInRupees } from './sources/shop';

/** Addresses that only forward to the real one. */
const SHORT =
  /^(amzn\.(in|to|eu)|a\.co|fkrt\.(it|co|cc|site)|dl\.flipkart\.com|myntr\.(it|in)|ajiio\.(in|co)|nyk\.ae|bit\.ly|bitli\.in|tinyurl\.com|t\.co|cutt\.ly|app\.meesho\.com|app\.myntra\.com|ajio\.app\.link|mee\.so|goo\.gl|linkredirect\.in|bittli\.in|hypd\.store|wishlink\.com)$/;
/** Query parameters that pick a colour, size or pack, and so matter. Everything else is tracking. */
const KEEP = ['pid', 'variant', 'skuId', 'v1', 'sku', 'id', 'navKey', 'modelCode', 'swatch'];

/** Finds the first web address in whatever was pasted, including a whole shared message. */
export function linkIn(text: string): URL | null {
  const match =
    /https?:\/\/[^\s<>"'`]+/i.exec(text)?.[0] ?? /(?:^|\s)((?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"'`]+)/i.exec(text)?.[1];
  if (!match) return null;
  try {
    const url = new URL(/^https?:/i.test(match) ? match.replace(/[),.;!?\]]+$/, '') : `https://${match}`);
    url.protocol = 'https:';
    url.hash = '';
    return url.hostname.includes('.') && !url.username && !/^[\d.]+$/.test(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

/** One spelling per product page, so tracking codes don't make a new product. */
export function plainLink(url: URL): string {
  const kept = KEEP.flatMap((name) => (url.searchParams.get(name) ? [`${name}=${url.searchParams.get(name)}`] : []));
  return `${url.hostname.toLowerCase().replace(/^(www|m)\./, '')}${url.pathname.replace(/\/+$/, '')}${kept.length ? `?${kept.join('&')}` : ''}`;
}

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
export const ownId = (shop: Shop, url: URL): string | null => OWN_ID[shop.pos]?.(url) || null;

/** The part of an address that reads like a product name. */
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
  return longest
    .replace(/[-_+]+/g, ' ')
    .split(' ')
    .filter((word) => word && !/^[a-z]*\d{5,}[a-z0-9]*$/i.test(word))
    .slice(0, 12)
    .join(' ');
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
    let next: string | null = null;
    try {
      const answer = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
      await answer.body?.cancel();
      next = answer.headers.get('location');
    } catch {
      /* handled below */
    }
    if (!next)
      throw new Oops(404, {
        code: 'not-found',
        error: "That short link doesn't open. Open it in your browser and copy the full address from there.",
      });
    current = new URL(next, current);
    // Some shorteners wrap the real address inside their own
    const inside =
      current.searchParams.get('url') ?? current.searchParams.get('dl') ?? current.searchParams.get('link');
    if (inside && /^https?:\/\//.test(inside) && !shopForHost(current.hostname)) current = new URL(inside);
    current.protocol = 'https:';
  }
  return current;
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
  const url = await follow(pasted),
    shop = shopForHost(url.hostname),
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
    if (!feedHandle(url) || !(await sellsInRupees(url.origin)))
      throw new Oops(404, {
        code: 'unknown-shop',
        error: "Prawl doesn't know that shop yet.",
        shop: name,
        words: wordsIn(url),
      });
    return {
      key: `web-${(await digest(link)).slice(0, 12)}`,
      shop: { id: 'web', name }, // its address, because anyone can call their shop Amazon
      url: `https://${link}`,
    };
  }

  const id = ownId(shop, url),
    words = wordsIn(url);
  if (shop.read === 'feed' ? feedHandle(url) : shop.read === 'page' && !shop.history && url.pathname.length > 2) {
    return { key: `${shop.id}-${(await digest(link)).slice(0, 12)}`, shop, url: url.href.split('#')[0]!.slice(0, 900) };
  }
  if (!id && words.split(' ').length < 2)
    throw new Oops(404, {
      code: 'not-a-product',
      error: `That link goes to ${shop.name}, but not to a product.`,
      shop: shop.name,
      words,
    });

  let key: string | null = null;
  if (words.split(' ').length > 1) {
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
