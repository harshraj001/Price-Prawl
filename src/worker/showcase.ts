import type { Hit, Product, Verdict } from '../shared/types';
import { judge } from '../shared/verdict';
import type { Bindings } from './env';
import { readNote, writeNote } from './notes';
import { readFresh } from './products';
import { record } from './record';
import { restingUntil, sourceFailed, sourceWorks } from './rest';

/** Things most people have heard of, so the first page has real answers to show. */
const KEYS = [
  '63-69920687', // iPhone 16
  '2-140602153', // AirPods Pro 2
  '2-166257614', // Sony WH-1000XM5
  '63-118790582', // Logitech MX Master 3S
  '63-81700457', // boAt Airdopes 141
  '63-69759328', // Nintendo Switch OLED
  '63-61459101', // Boldfit yoga mat
  '63-58942137', // JBL Flip 6
  '63-97520238', // Dyson Airwrap
  '63-77184668', // LEGO Ferrari
  '2-153760079', // OnePlus 13R
  '63-76710907', // Galaxy S24 FE
  '63-71531135', // Prestige induction cooktop
  '63-65143497', // Canon EOS R50
  '63-93632098', // Havells mixer grinder
  '63-29932256', // Instant Pot
];
export type Example = Hit & { answer: Verdict['answer'] };
/** `tried` moves on even when a read fails, so one broken product can't hold up the queue. */
interface Entry {
  at: number;
  tried: number;
  example: Example | null;
}
const NOTE = 'examples',
  TOO_OLD = 3 * 86_400_000;

/** Checks the ones that have waited longest, so all of them are seen a few times a day. */
export async function refreshExamples(env: Bindings, count = 1): Promise<number> {
  if (await restingUntil(env)) return 0;
  const known = (await readNote<Record<string, Entry>>(env, NOTE))?.value ?? {};
  const next = [...KEYS].sort((a, b) => (known[a]?.tried ?? 0) - (known[b]?.tried ?? 0)).slice(0, count);
  await Promise.all(
    next.map(async (key) => {
      try {
        const product = await readFresh(key, null),
          { name, image, price, shop, shopName } = product;
        if (!(await record(env, product)).believed) throw new Error('Too cheap to believe yet');
        known[key] = {
          at: Date.now(),
          tried: Date.now(),
          example: { key, name, image, price, shop, shopName, answer: judge(product).answer },
        };
        await sourceWorks(env);
      } catch (error) {
        console.warn('example skipped', key, String(error));
        known[key] = { at: known[key]?.at ?? 0, tried: Date.now(), example: known[key]?.example ?? null };
        await sourceFailed(env, error);
      }
    }),
  );
  const current = Object.fromEntries(KEYS.flatMap((key) => (known[key] ? [[key, known[key]]] : [])));
  await writeNote(env, NOTE, current);
  return next.length;
}

/** One of each answer, a different set each day. */
export async function getExamples(env: Bindings, day: number): Promise<Example[]> {
  const known = Object.values((await readNote<Record<string, Entry>>(env, NOTE))?.value ?? {}).flatMap((entry) =>
    entry.example && entry.at > Date.now() - TOO_OLD ? [entry.example] : [],
  );
  const picks: Example[] = [];
  for (const answer of ['buy', 'wait', 'else'] as const) {
    const some = known.filter((example) => example.answer === answer);
    if (some.length) picks.push(some[day % some.length]!);
  }
  for (let i = 0; picks.length < 3 && i < known.length; i++) {
    const one = known[(day + i) % known.length]!;
    if (one.answer !== 'unsure' && !picks.includes(one)) picks.push(one);
  }
  return upToDate(env, picks);
}
/** Somebody may have opened these since we wrote them down, and their page must not say something else. */
async function upToDate(env: Bindings, picks: Example[]): Promise<Example[]> {
  const { results } = await env.DB.prepare(
    'SELECT key, data FROM products WHERE key IN (SELECT value FROM json_each(?))',
  )
    .bind(JSON.stringify(picks.map(({ key }) => key)))
    .all<{ key: string; data: string }>();
  const now = new Map(results.map(({ key, data }) => [key, JSON.parse(data) as Product]));
  return picks.flatMap((pick) => {
    const product = now.get(pick.key);
    if (!product) return [pick];
    const { answer } = judge(product);
    return answer === 'unsure' ? [] : [{ ...pick, price: product.price, answer }];
  });
}
