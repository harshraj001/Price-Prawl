import { buildPushPayload } from '@block65/webcrypto-web-push';
import { rupees } from '../shared/days';
import type { Product } from '../shared/types';
import type { Bindings } from './env';

interface Waiting {
  id: number;
  key: string;
  price: number;
  data: string;
  endpoint: string | null;
  p256dh: string | null;
  auth: string | null;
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
  GIVE_UP = 10;
export const MOST_DEVICES = 10;

/**
 * Sends what hasn't been sent yet, a few at a time. One device hearing it is enough to call it sent:
 * trying again for a broken one would repeat it on the others. If none could be reached, we try again for an hour.
 */
export async function sendWaiting(env: Bindings, limit = 12): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.key, c.price, p.data, s.endpoint, s.p256dh, s.auth FROM (SELECT * FROM catches WHERE sent = 0 ORDER BY at LIMIT ?) c
     JOIN products p ON p.key = c.key LEFT JOIN pushes s ON s.user_id = c.user_id ORDER BY c.at, c.id`,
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
      if (heard || !answers.includes('failed'))
        steps.push(env.DB.prepare('UPDATE catches SET sent = 1 WHERE id = ?').bind(id));
    }),
  );
  if (steps.length)
    await env.DB.batch([
      ...steps,
      env.DB.prepare('DELETE FROM pushes WHERE failures >= ?').bind(GIVE_UP),
      env.DB.prepare('UPDATE catches SET sent = 1 WHERE sent = 0 AND at < ?').bind(Date.now() - 3_600_000),
    ]);
  return sent;
}
async function tell(env: Bindings, row: Waiting): Promise<'sent' | 'gone' | 'failed' | 'nobody'> {
  if (!row.endpoint) return 'nobody';
  const product = JSON.parse(row.data) as Product;
  return send(
    env,
    { endpoint: row.endpoint, p256dh: row.p256dh!, auth: row.auth! },
    {
      title: `It's ${rupees(row.price)} now`,
      body: `${product.name.slice(0, 90)} at ${product.shopName} reached your price.`,
      url: `/p/${row.key}`,
      tag: `catch-${row.id}`,
      ...(product.image && { image: product.image }),
    },
  );
}
