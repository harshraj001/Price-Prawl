import { buildPushPayload } from '@block65/webcrypto-web-push';
import { rupees } from '../shared/days';
import type { Product } from '../shared/types';
import type { Bindings } from './env';

interface Waiting {
  id: number;
  key: string;
  price: number;
  at: number;
  data: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}
const SERVICES = /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
/** Only the browsers' own push services, so nobody can point our Worker at another address. */
export const isPushAddress = (endpoint: string): boolean => {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && SERVICES.test(url.hostname);
  } catch {
    return false;
  }
};

export async function send(
  env: Bindings,
  to: { endpoint: string; p256dh: string; auth: string },
  message: { title: string; body: string; url: string; tag: string; image?: string },
): Promise<'sent' | 'gone' | 'failed'> {
  if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE) return 'failed';
  try {
    const request = await buildPushPayload(
      { data: message, options: { ttl: 86_400, urgency: 'high' } },
      { endpoint: to.endpoint, expirationTime: null, keys: { p256dh: to.p256dh, auth: to.auth } },
      { subject: env.ORIGIN, publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE },
    );
    const answer = await fetch(to.endpoint, { ...request, signal: AbortSignal.timeout(8000) } as RequestInit);
    await answer.body?.cancel();
    if (answer.status === 404 || answer.status === 410) return 'gone';
    if (!answer.ok) console.warn('push refused', answer.status);
    return answer.ok ? 'sent' : 'failed';
  } catch (error) {
    console.warn('push failed', String(error));
    return 'failed';
  }
}

/** The free plan allows 50 outgoing requests in one run, and the cat needs some for the shops. */
const MOST_AT_ONCE = 30,
  /** A browser that refuses this often in a row isn't coming back. */
  GIVE_UP = 10,
  KEEP_TRYING = 3_600_000;
export const MOST_DEVICES = 10;

/**
 * Sends what hasn't been sent yet, a few at a time. One device hearing it is enough to call it sent:
 * trying again for a broken one would repeat it on the others. If none could be reached, we try again for an hour.
 * Whoever has no notifications sees it in their list, and devices that failed lately go last, so neither holds up the rest.
 */
export async function sendWaiting(env: Bindings, limit = 12): Promise<number> {
  await env.DB.prepare(
    'UPDATE catches SET sent = 1 WHERE sent = 0 AND user_id NOT IN (SELECT user_id FROM pushes)',
  ).run();
  const { results } = await env.DB.prepare(
    `WITH next AS (
       SELECT id, key, price, user_id, at, (SELECT MIN(failures) FROM pushes WHERE user_id = catches.user_id) AS failures
       FROM catches WHERE sent = 0 ORDER BY failures, at LIMIT ?
     )
     SELECT c.id, c.key, c.price, c.at, p.data, s.endpoint, s.p256dh, s.auth FROM next c
     JOIN products p ON p.key = c.key JOIN pushes s ON s.user_id = c.user_id ORDER BY c.failures, c.at, c.id`,
  )
    .bind(limit)
    .all<Waiting>();
  const byCatch = new Map<number, Waiting[]>();
  for (const row of results) byCatch.set(row.id, [...(byCatch.get(row.id) ?? []), row]);
  const now: [number, Waiting[]][] = [];
  let room = MOST_AT_ONCE;
  for (const [id, rows] of byCatch) {
    if (rows.length > room) break;
    room -= rows.length;
    now.push([id, rows]);
  }
  const steps: D1PreparedStatement[] = [];
  let sent = 0;
  await Promise.all(
    now.map(async ([id, rows]) => {
      const answers = await Promise.all(rows.map((row) => tell(env, row)));
      rows.forEach(({ endpoint }, i) => {
        if (answers[i] === 'gone') steps.push(env.DB.prepare('DELETE FROM pushes WHERE endpoint = ?').bind(endpoint));
        else if (answers[i] === 'failed')
          steps.push(env.DB.prepare('UPDATE pushes SET failures = failures + 1 WHERE endpoint = ?').bind(endpoint));
        else if (answers[i] === 'sent')
          steps.push(
            env.DB.prepare('UPDATE pushes SET failures = 0 WHERE endpoint = ? AND failures > 0').bind(endpoint),
          );
      });
      const heard = answers.filter((answer) => answer === 'sent').length;
      sent += heard;
      if (heard || !answers.includes('failed') || rows[0]!.at < Date.now() - KEEP_TRYING)
        steps.push(env.DB.prepare('UPDATE catches SET sent = 1 WHERE id = ?').bind(id));
    }),
  );
  if (steps.length)
    await env.DB.batch([...steps, env.DB.prepare('DELETE FROM pushes WHERE failures >= ?').bind(GIVE_UP)]);
  return sent;
}
async function tell(env: Bindings, row: Waiting): Promise<'sent' | 'gone' | 'failed'> {
  const product = JSON.parse(row.data) as Product;
  return send(env, row, {
    title: `It's ${rupees(row.price)} now`,
    body: `${product.name.slice(0, 90)} at ${product.shopName} reached your price.`,
    url: `/p/${row.key}`,
    tag: `catch-${row.id}`,
    ...(product.image && { image: product.image }),
  });
}
