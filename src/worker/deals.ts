import { isClear } from '../shared/names';
import { isExtra, isUsed } from '../shared/same';
import type { Deal } from '../shared/types';
import type { Bindings } from './env';
import { readNote, writeNote } from './notes';
import { dealList, type RawDeal } from './sources/buyhatke';

const TOO_OLD = 30 * 60_000,
  MOST = 240;

/** New things with a name that says what they are, biggest drop first. The same thing in five colours is listed once. */
export function pickDeals(all: RawDeal[]): RawDeal[] {
  const seen = new Set<string>();
  return all
    .filter(({ name, off }) => off >= 8 && off <= 85 && isClear(name) && !isExtra(name) && !isUsed(name))
    .sort((a, b) => b.off - a.off)
    .filter(({ shop, price, name }) => {
      const thing = [shop, price, name.split(/[,|(]/)[0]!.trim().toLowerCase()].join('|');
      return !seen.has(thing) && seen.add(thing);
    })
    .slice(0, MOST);
}

export async function refreshDeals(env: Bindings): Promise<void> {
  const note = await readNote<Deal[]>(env, 'deals');
  if (note && Date.now() - note.at < TOO_OLD) return;
  const checkedAt = Date.now(),
    deals = pickDeals(await dealList()).map((deal): Deal => ({ ...deal, checkedAt }));
  if (deals.length) await writeNote(env, 'deals', deals);
}
export async function getDeals(env: Bindings): Promise<{ deals: Deal[]; at: number }> {
  let note = await readNote<Deal[]>(env, 'deals');
  if (!note) {
    await refreshDeals(env);
    note = await readNote<Deal[]>(env, 'deals');
  }
  return { deals: note?.value ?? [], at: note?.at ?? 0 };
}
