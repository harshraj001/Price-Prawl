import list from './shops.json';
import type { Level, Shop } from './types';
export const SHOPS = list as Shop[];
export const levelOf = (s: Shop): Level => (s.history ? 'history' : s.read ? 'live' : s.compare ? 'compare' : 'new');
const byHost = new Map<string, Shop>();
for (const s of SHOPS) for (const h of s.hosts) if (!byHost.has(h)) byHost.set(h, s);
const byPos = new Map(SHOPS.map((s) => [s.pos, s])),
  byId = new Map(SHOPS.map((s) => [s.id, s])),
  bare = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, ''),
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
