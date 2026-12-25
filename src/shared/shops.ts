import list from './shops.json';
import type { Level, Shop } from './types';
export const SHOPS = list as Shop[];
export const levelOf = (s: Shop): Level => (s.history ? 'history' : s.read ? 'live' : s.compare ? 'compare' : 'new');
const byHost = new Map<string, Shop>();
for (const s of SHOPS) for (const h of s.hosts) if (!byHost.has(h)) byHost.set(h, s);
const byPos = new Map(SHOPS.map((s) => [s.pos, s])),
  byId = new Map(SHOPS.map((s) => [s.id, s])),
  bare = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, ''),
  spelled = (name: string) => bare(name.replace(/&/g, ' and ')),
  byName = new Map([...SHOPS].reverse().flatMap((s) => [s.id, s.name].map((name) => [bare(name), s] as const)));
/** Finds the shop for an address, including its subdomains. The longest match wins, so luxe.ajio.com isn't mistaken for ajio.com. */
export function shopForHost(host: string): Shop | null {
  let h = host.toLowerCase().replace(/\.$/, '');
  while (h.includes('.')) {
    const s = byHost.get(h);
    if (s) return s;
    h = h.slice(h.indexOf('.') + 1);
  }
  return null;
}
export const shopForPos = (pos: number): Shop | null => byPos.get(pos) ?? null;
export const shopById = (id: string): Shop | null => byId.get(id) ?? null;
/** Prices from elsewhere name their shop in many ways: "Tata CLiQ", "tatacliq", "reliance digital". */
export const shopByName = (name: string): Shop | null => byName.get(bare(name)) ?? null;

/** The short addresses that shops share from their apps. find.ts follows them; here it's enough to know whose they are. */
const SHORT: Record<string, string> = {
  'amzn.in': 'amazon',
  'amzn.to': 'amazon',
  'amzn.eu': 'amazon',
  'a.co': 'amazon',
  'fkrt.it': 'flipkart',
  'fkrt.co': 'flipkart',
  'fkrt.cc': 'flipkart',
  'fkrt.site': 'flipkart',
  'myntr.it': 'myntra',
  'myntr.in': 'myntra',
  'ajiio.in': 'ajio',
  'ajiio.co': 'ajio',
  'ajio.app.link': 'ajio',
  'nyk.ae': 'nykaa',
  'mee.so': 'meesho',
};
export interface ShopSearch {
  shops: Shop[];
  /** The one that was clearly meant, when others match too. */
  exact: Shop | null;
  /** When nothing matches: the one they may have meant. */
  guess: Shop | null;
}
/** Finds shops by part of a name or an address. Only letters and digits count, so "bo at" is boAt and "levis" is Levi's. */
export function searchShops(text: string): ShopSearch {
  const link = /https?:\/\/([^\s/?#]+)/i.exec(text)?.[1], // it may be inside a whole shared message
    typed = (link ?? text.trim().split('/')[0]!).toLowerCase().replace(/^www\./, ''),
    own = /\.[a-z]{2,}$/.test(typed) ? (shopForHost(typed) ?? shopById(SHORT[typed] ?? '')) : null;
  if (own) return { shops: [own], exact: own, guess: null };
  const forms = [...new Set([bare(typed), spelled(typed)])].filter(Boolean);
  if (!forms.length) return { shops: typed ? [] : SHOPS, exact: null, guess: null };
  const shops = SHOPS.filter((shop) => namesOf(shop).some((name) => forms.some((form) => name.includes(form)))),
    exact = shopByName(typed) ?? (shops.length === 1 ? shops[0]! : null);
  return { shops, exact, guess: shops.length ? null : nearest(typed) };
}
/** Everything a shop can be found by. The ending of its address is left out, or "in" would find nearly all of them. */
const namesOf = (shop: Shop): string[] => [
  bare(shop.name),
  spelled(shop.name),
  ...shop.hosts.map((host) => bare(host.replace(/\.(co\.in|[a-z]+)$/, ''))),
];
function nearest(typed: string): Shop | null {
  // "amazon india" or "amazon.com": it starts with a name we know
  const first = SHOPS.find(
    (shop) => bare(shop.name).length > 3 && new RegExp(`^${bare(shop.name)}[^a-z0-9]`).test(typed),
  );
  if (first) return first;
  const word = spelled(typed),
    most = word.length < 4 ? 0 : word.length < 8 ? 1 : 2;
  let best: Shop | null = null,
    least = most + 0.99;
  for (const shop of SHOPS)
    for (const name of namesOf(shop)) {
      // Of two names that are as close, the one of the same length
      const far = apart(word, name) + Math.min(0.9, Math.abs(name.length - word.length) / 20);
      if (far < least) [best, least] = [shop, far];
    }
  return best;
}
/** How many letters are wrong, missing, extra or swapped. The name may go on, because someone may still be typing. */
function apart(typed: string, name: string): number {
  let before: number[] = [],
    row = Array.from({ length: name.length + 1 }, (_, i) => i);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= name.length; j++) {
      const swapped = i > 1 && j > 1 && typed[i - 1] === name[j - 2] && typed[i - 2] === name[j - 1];
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (typed[i - 1] === name[j - 1] ? 0 : 1),
        swapped ? before[j - 2]! + 1 : Infinity,
      );
    }
    [before, row] = [row, next];
  }
  return Math.min(...row);
}
