import { type Bindings, Oops } from './env';
import { readNote, writeNote } from './notes';
import { Refused } from './sources/history';

const MINUTE = 60_000,
  /** One page that doesn't open says little. This many in a row mean the source is down. */
  MANY = 3;
interface Rest {
  until: number;
  times: number;
}
/**
 * When the price source refuses us or is down, we stop asking on our own for a while: 15 minutes at first, up to two hours.
 * What a visitor asks for still goes through, one page at a time.
 */
export async function takeRest(env: Bindings): Promise<void> {
  const last = (await readNote<Rest>(env, 'rest'))?.value,
    now = Date.now();
  if (last && last.until > now) return; // another job heard the same a moment ago
  const times = last && last.until > now - 6 * 60 * MINUTE ? last.times + 1 : 1;
  await writeNote(env, 'rest', { until: now + Math.min(15 * 2 ** (times - 1), 120) * MINUTE, times });
}
/** When we may ask again, or null when we may ask now. */
export async function restingUntil(env: Bindings): Promise<number | null> {
  const until = (await readNote<Rest>(env, 'rest'))?.value.until ?? 0;
  return until > Date.now() ? until : null;
}

/**
 * For whoever couldn't read a page of the price source. True when the source is the trouble and not that page:
 * it refused us, or nothing has opened for a while. Then we rest, and nobody should hold it against the product.
 */
export async function sourceFailed(env: Bindings, error: unknown): Promise<boolean> {
  if (!(error instanceof Oops) || error.status !== 503) return false;
  if (!(error instanceof Refused)) {
    const row = await env.DB.prepare(
      `INSERT INTO notes (name, value, at) VALUES ('misses', 1, ?)
       ON CONFLICT DO UPDATE SET value = value + 1, at = excluded.at RETURNING value`,
    )
      .bind(Date.now())
      .first<{ value: string }>();
    if (Number(row?.value) < MANY) return false;
  }
  await takeRest(env);
  return true;
}
/** A page opened, so whatever was wrong is over, and the next rest is a short one again. */
export async function sourceWorks(env: Bindings): Promise<void> {
  await env.DB.prepare(
    "DELETE FROM notes WHERE name IN ('misses', 'rest') AND (name = 'misses' OR value ->> '$.until' <= ?)",
  )
    .bind(Date.now())
    .run();
}
