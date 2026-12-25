import type { Bindings } from './env';
import { readNote, writeNote } from './notes';

const MINUTE = 60_000;
interface Rest {
  until: number;
  times: number;
}
/**
 * When the price source refuses us, we stop asking on our own for a while: 15 minutes at first, up to two hours.
 * What a visitor asks for still goes through, one page at a time.
 */
export async function takeRest(env: Bindings): Promise<void> {
  const last = (await readNote<Rest>(env, 'rest'))?.value,
    times = last && last.until > Date.now() - 6 * 60 * MINUTE ? last.times + 1 : 1;
  await writeNote(env, 'rest', { until: Date.now() + Math.min(15 * 2 ** (times - 1), 120) * MINUTE, times });
}
/** When we may ask again, or null when we may ask now. */
export async function restingUntil(env: Bindings): Promise<number | null> {
  const until = (await readNote<Rest>(env, 'rest'))?.value.until ?? 0;
  return until > Date.now() ? until : null;
}
