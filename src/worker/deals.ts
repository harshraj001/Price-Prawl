import { calendar, tidy, today, withReading } from '../shared/days';
import { isClear } from '../shared/names';
import { isExtra, isUsed } from '../shared/same';
import { shopById } from '../shared/shops';
import { sketch } from '../shared/trend';
import type { Deal, Product, Verdict } from '../shared/types';
import { compare, judge } from '../shared/verdict';
import { publishSales, visitNext } from './brands';
import { type Bindings, Oops } from './env';
import { readNote, writeNote } from './notes';
import { sendWaiting } from './push';
import { readFresh } from './products';
import { type Before, record } from './record';
import { restingUntil, sourceFailed, sourceWorks } from './rest';
import { dealLists, type FoundItem, searchItems } from './sources/history';
import { kindOf, LISTED, TOPICS } from './topics';

const HOUR = 3_600_000,
  MOST = 480,
  /** Percent below usual. Less isn't worth a trip, and more is a mistake on the page. */
  LEAST_OFF = 8,
  MOST_OFF = 85,
  /** The same as a share of the usual price, for the database. */
  CHEAP = 1 - LEAST_OFF / 100,
  /** A deal we haven't seen for this long may be over. */
  TOO_OLD = 36 * HOUR;

/** How many percent below usual, or 0 when that doesn't make it a deal. */
const offOf = (price: number, usual: number): number => {
  const off = Math.round((1 - price / usual) * 100);
  return price <= usual * CHEAP && off <= MOST_OFF ? off : 0;
};
/** Whether people would know what it is, and would be buying the thing itself, new. */
const isProper = (name: string): boolean => isClear(name) && !isExtra(name) && !isUsed(name);
/** The same thing in five colours. */
const thing = (name: string): string => name.split(/[,|(]/)[0]!.trim().toLowerCase().split(/\s+/).slice(0, 6).join(' ');

/** The best-known things a search found, leaving out what it wasn't about: looking for air fryers also finds paper liners. */
export function bestKnown(items: FoundItem[], most = 12): FoundItem[] {
  const sorts = new Map<number, number>(),
    seen = new Set<string>();
  for (const { sort } of items) sorts.set(sort, (sorts.get(sort) ?? 0) + 1);
  return items
    .filter(({ sort, price, name }) => sorts.get(sort)! >= items.length * 0.15 && price >= 99 && isProper(name))
    .sort((a, b) => b.fame - a.fame)
    .filter(({ name }) => !seen.has(thing(name)) && seen.add(thing(name)))
    .slice(0, most);
}

/** A product that is cheaper than it normally is, or null. Only its own price record counts, never the shop's crossed-out price. */
export function asDeal(product: Product, group: string, now = today()): Deal | null {
  const { key, name, image, price, shop, shopName, mrp, rating, ratings, checkedAt } = product,
    last = product.history.at(-1)?.[1] ?? null,
    history = withReading(product.history, price, now),
    { answer, usual, low, days } = judge({ ...product, history }, now, last);
  if (!product.inStock || !image || !usual || !low || !isProper(name)) return null;
  if (answer !== 'buy' && answer !== 'wait') return null; // we can't say, or another shop has it for much less
  const off = offOf(price, usual),
    high = Math.max(...calendar(history, now).filter((day) => day !== null));
  if (!off) return null;
  return {
    key,
    name: name.slice(0, 140),
    image,
    price,
    shop,
    shopName,
    usual,
    off,
    group,
    low,
    high,
    days,
    mrp,
    rating,
    ratings,
    trend: sketch(history, now),
    checkedAt,
  };
}

/** How good a deal is: how far it fell, whether it was ever cheaper, and whether many people like it. */
const worth = ({ off, low, price, rating, ratings }: Deal): number =>
  Math.min(off, 60) +
  (low === null || compare(low, price) === 'less' ? 0 : 14) +
  Math.log10(1 + (ratings ?? 0)) * ((rating ?? 0) >= 4 ? 3 : 1);
/** One we have read ourselves. The others are what the source reports, and that is often wrong. */
const isChecked = (deal: Deal): boolean => deal.days !== null;
interface Scored {
  deal: Deal;
  score: number;
}
const inOrder = (a: Scored, b: Scored): number =>
  Number(isChecked(b.deal)) - Number(isChecked(a.deal)) || b.score - a.score;
/**
 * Best first, but with every kind near the top: each next one of a kind has to be a little better.
 * Those we haven't checked come after all the others.
 */
export function pickDeals(all: Deal[]): Deal[] {
  const seen = new Set<string>(),
    kinds = new Map<string, number>();
  return all
    .map((deal) => ({ deal, score: worth(deal) }))
    .sort(inOrder)
    .filter(({ deal: { shop, price, name } }) => {
      const id = [shop, price, thing(name)].join('|');
      return !seen.has(id) && seen.add(id);
    })
    .map(({ deal, score }) => {
      const place = kinds.get(deal.group) ?? 0;
      kinds.set(deal.group, place + 1);
      return { deal, score: score - place * 2.5 };
    })
    .sort(inOrder)
    .slice(0, MOST)
    .map(({ deal }) => deal);
}

/** Puts products in the queue, best known first. One already there only moves up when a search shows a price that would change our mind. */
async function queue(env: Bindings, kind: string, found: { key: string; price: number }[]): Promise<number> {
  if (!found.length) return 0;
  await env.DB.prepare(
    `INSERT INTO finds (key, kind, listed, due) SELECT value ->> 'key', ?2, ?3, key FROM json_each(?1) WHERE true
     ON CONFLICT (key) DO UPDATE SET listed = excluded.listed, due = CASE
       WHEN usual IS NOT NULL AND (off > 0) <> (
         (SELECT value ->> 'price' FROM json_each(?1) WHERE value ->> 'key' = finds.key) BETWEEN 1 AND usual * ${CHEAP}
       ) THEN excluded.due ELSE due END`,
  )
    .bind(JSON.stringify(found), kind, Date.now())
    .run();
  return found.length;
}
/** Looks for well-known things of one kind in one shop. */
export async function searchTopic(env: Bindings, turn: number): Promise<string> {
  const { kind, words, pos } = TOPICS[turn % TOPICS.length]!,
    items = (await searchItems(words, pos)).filter((item) => item.pos === pos),
    found = bestKnown(items).map(({ ip, price }) => ({ key: `${pos}-${ip}`, price }));
  await sourceWorks(env);
  return `${words}: ${await queue(env, kind, found)}`;
}
/** Takes over what the source itself says has dropped, until we have read those products ourselves. */
export async function readLists(env: Bindings): Promise<number> {
  const now = Date.now(),
    found = (await dealLists()).flatMap(({ list, ...item }, place) => {
      const group = LISTED[list],
        off = offOf(item.price, item.usual),
        good = off > 0 && item.image && isProper(item.name);
      if (!group) return [];
      const deal: Deal = {
        ...item,
        off,
        group,
        low: null,
        high: null,
        days: null,
        mrp: null,
        trend: '',
        checkedAt: now,
      };
      return [{ key: item.key, group, place, off: good ? off : 0, deal: good ? deal : null }];
    }),
    // What we read ourselves is better, unless we haven't been able to for half a day
    ours = `usual IS NOT NULL AND due > ?2 - ${12 * HOUR}`;
  if (found.length)
    await env.DB.prepare(
      `INSERT INTO finds (key, kind, listed, due, off, deal)
       SELECT value ->> 'key', value ->> 'group', ?2, value ->> 'place', value ->> 'off', value -> 'deal' FROM json_each(?1) WHERE true
       ON CONFLICT (key) DO UPDATE SET listed = excluded.listed,
         off = CASE WHEN ${ours} THEN off ELSE excluded.off END,
         deal = CASE WHEN ${ours} THEN deal ELSE excluded.deal END`,
    )
      .bind(JSON.stringify(found), now)
      .run();
  return found.length;
}

interface Known extends Before {
  key: string;
  url: string | null;
  shop: string | null;
}
/** Whether its price comes from the price source, and not from the shop itself. */
const isListed = (key: string): boolean => /^\d/.test(key);
/** Reads a product now, with the prices we wrote down ourselves when its shop publishes none. */
async function readNow(env: Bindings, known: Known): Promise<{ product: Product; believed: boolean }> {
  const shop = known.shop ? shopById(known.shop) : null,
    product = await readFresh(known.key, known.url, shop ?? undefined),
    { believed } = await record(env, product, known.url === null ? null : known);
  if (product.source !== 'shop') return { product, believed };
  const { results } = await env.DB.prepare('SELECT day, price FROM prices WHERE key = ? AND day > ? ORDER BY day')
    .bind(known.key, today() - 180)
    .all<{ day: number; price: number }>();
  return { product: { ...product, history: tidy(results.map(({ day, price }) => [day, day, price])) }, believed };
}
/** What we keep as its usual price. Without a record, what it costs now is all we know, and that makes it no deal. */
const usualOf = (product: Product): number => judge(product).usual ?? product.price;
const DEALS = 'SELECT key FROM (SELECT key FROM finds WHERE off > 0 AND due <= ?1 ORDER BY due LIMIT ?2)',
  OTHERS = 'SELECT key FROM (SELECT key FROM finds WHERE off = 0 AND due <= ?1 ORDER BY due LIMIT ?2)';
/** Reads the products that are due, deals before anything else, and decides whether each one is a deal. */
export async function lookAround(
  env: Bindings,
  count: number,
  /** Puts the others first. Hundreds of deals would leave no time for anything new. */
  newFirst = false,
): Promise<{ read: number; deals: number; failed: number }> {
  const now = Date.now(),
    // Counted as failed until it's done, so even a page that breaks this run waits longer each time
    { results: due } = await env.DB.prepare(
      `UPDATE finds SET failures = failures + 1, due = ?1 + (failures + 1) * ${2 * HOUR} WHERE key IN (
         ${newFirst ? OTHERS : DEALS} UNION ALL ${newFirst ? DEALS : OTHERS} LIMIT ?2
       ) RETURNING key, kind`,
    )
      .bind(now, count)
      .all<{ key: string; kind: string }>(),
    kinds = new Map(due.map(({ key, kind }) => [key, kind])),
    { results } = await env.DB.prepare(
      `SELECT j.value AS key, p.url, p.price, p.doubt, p.doubt_at, p.data ->> 'shop' AS shop
       FROM json_each(?) j LEFT JOIN products p ON p.key = j.value`,
    )
      .bind(JSON.stringify([...kinds.keys()]))
      .all<Known>();
  let deals = 0,
    failed = 0;
  await Promise.all(
    results.map(async (known) => {
      const { key } = known;
      try {
        const { product, believed } = await readNow(env, known),
          deal = believed ? asDeal(product, kinds.get(key)!) : null,
          usual = usualOf(product),
          near = product.price < usual * 0.96;
        if (deal) deals++;
        await env.DB.prepare('UPDATE finds SET failures = 0, usual = ?2, off = ?3, deal = ?4, due = ?5 WHERE key = ?1')
          .bind(
            key,
            usual,
            deal?.off ?? 0,
            deal && JSON.stringify(deal),
            now + (!believed ? 0.25 : deal ? 10 : near ? 24 : 72) * HOUR,
          )
          .run();
        if (isListed(key)) await sourceWorks(env);
      } catch (error) {
        failed++;
        console.warn('look failed', key, String(error));
        if (isListed(key) && (await sourceFailed(env, error)))
          await env.DB.prepare('UPDATE finds SET failures = failures - 1 WHERE key = ?').bind(key).run();
        else if (error instanceof Oops && error.status === 404)
          await env.DB.prepare('DELETE FROM finds WHERE key = ?').bind(key).run();
      }
    }),
  );
  return { read: due.length - failed, deals, failed };
}

interface Drops {
  deals: Deal[];
  /** How many products we know the usual price of. */
  known: number;
}
/** Writes down the deals for everyone, so that showing them takes a single row. */
export async function publishDeals(env: Bindings): Promise<number> {
  const [rows, count] = await env.DB.batch<{ deal: string } | { known: number; all: number }>([
      env.DB.prepare('SELECT deal FROM finds WHERE off > 0 AND deal IS NOT NULL'),
      env.DB.prepare('SELECT COUNT(usual) AS known, COUNT(*) AS "all" FROM finds'),
    ]),
    fresh = (rows!.results as { deal: string }[])
      .map(({ deal }) => JSON.parse(deal) as Deal)
      .filter(({ checkedAt }) => checkedAt > Date.now() - TOO_OLD),
    deals = pickDeals(fresh),
    { known, all } = count!.results[0] as { known: number; all: number };
  if (!all) return 0; // nothing was looked at yet, which isn't the same as finding nothing
  await writeNote(env, 'deals', { deals, known } satisfies Drops);
  return deals.length;
}

/**
 * A visitor just had this product read. If many people know it and it's cheaper than usual, others will want to see it too.
 * If it isn't, it goes off the list, and stays off whatever the source reports, until we read it again.
 */
export async function notice(env: Bindings, product: Product, verdict: Verdict = judge(product)): Promise<void> {
  if (product.source === 'shop') return; // brands.ts looks after those
  const kind = kindOf(product.name),
    // The page's own verdict, because it knows when the record ended and whether the price can be believed
    sure = verdict.answer === 'buy' || verdict.answer === 'wait',
    deal = sure ? asDeal(product, kind ?? 'Other') : null,
    // One the hunt chose is well known already, whatever its name and its ratings say
    famous = kind !== null && (product.ratings ?? 0) >= 100,
    usual = usualOf(product),
    now = Date.now();
  if (deal)
    await env.DB.prepare(
      `INSERT INTO finds (key, kind, listed, due, usual, off, deal) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
       WHERE ?8 OR EXISTS (SELECT 1 FROM finds WHERE key = ?1)
       ON CONFLICT (key) DO UPDATE SET listed = excluded.listed, due = excluded.due, usual = excluded.usual, off = excluded.off,
         deal = json_set(excluded.deal, '$.group', kind), failures = 0`,
    )
      .bind(product.key, deal.group, now, now + 10 * HOUR, usual, deal.off, JSON.stringify(deal), famous ? 1 : 0)
      .run();
  else
    await env.DB.prepare('UPDATE finds SET usual = ?2, off = 0, deal = NULL, due = ?3, failures = 0 WHERE key = ?1')
      .bind(product.key, usual, now + 24 * HOUR)
      .run();
}

/** What the cat does with this minute. */
async function takeTurn(env: Bindings, turn: number, lap: number): Promise<unknown> {
  if (turn === 5) return { deals: await publishDeals(env) };
  if (turn === 8) return visitNext(env);
  if (turn === 9) return { sales: await publishSales(env) };
  // Someone who waits for a price goes first. Devices that didn't answer are only tried every five minutes
  const tried = await sendWaiting(env, turn % 5 === 1);
  if (tried) return { tried };
  // While the price source wants to be left alone, the brands can have its turns
  if (await restingUntil(env)) return visitNext(env);
  if (turn === 0) return searchTopic(env, lap);
  return lookAround(env, 1, turn % 3 === 0);
}
/** Runs every minute, and does one small thing. Free Workers get very little time per run, and the shops shouldn't notice us. */
export async function hunt(env: Bindings, minute: number): Promise<void> {
  let report: unknown;
  try {
    report = await takeTurn(env, minute % 10, Math.floor(minute / 10));
  } catch (error) {
    await sourceFailed(env, error);
    report = `failed: ${String(error)}`;
    console.error('hunt', error);
  }
  await writeNote(env, 'hunt', report);
}

export async function getDeals(env: Bindings): Promise<Drops & { at: number }> {
  let note = await readNote<Drops>(env, 'deals');
  if (!note) {
    // A brand new site. The source's own lists will do until the hunt has gone on for a while
    await readLists(env);
    await publishDeals(env);
    note = await readNote<Drops>(env, 'deals');
  }
  return { deals: note?.value.deals ?? [], known: note?.value.known ?? 0, at: note?.at ?? 0 };
}
/** For the home page: the best of each kind, and then the next best. Only those we checked ourselves. */
export function oneOfEach(all: Deal[], most = 8): Deal[] {
  const deals = all.filter(isChecked),
    first = deals.filter((deal, i) => deals.findIndex((other) => other.group === deal.group) === i);
  return [...first, ...deals.filter((deal) => !first.includes(deal))].slice(0, most);
}
