import type { Ctx } from './env';

/**
 * Keeps an answer that is the same for everyone in the data center that gave it, because the database can be an ocean away.
 * Nothing about a visitor may ever go through here.
 */
export async function nearby<T>(
  c: Ctx,
  name: string,
  seconds: number,
  make: () => Promise<T>,
  worthKeeping: (value: T) => boolean = () => true,
): Promise<T> {
  const at = `${c.env.ORIGIN}/nearby/${encodeURIComponent(name)}`,
    kept = await caches.default.match(at);
  if (kept) return kept.json<T>();
  const value = await make();
  if (worthKeeping(value))
    c.executionCtx.waitUntil(
      caches.default.put(at, Response.json(value, { headers: { 'cache-control': `max-age=${seconds}` } })),
    );
  return value;
}
