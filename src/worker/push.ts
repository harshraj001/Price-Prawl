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

/** Sends what hasn't been sent yet, a few at a time. Anything that fails is tried again for an hour. */
export async function sendWaiting(env: Bindings, limit = 12): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.key, c.price, p.data, s.endpoint, s.p256dh, s.auth FROM (SELECT * FROM catches WHERE sent = 0 ORDER BY at LIMIT ?) c
     JOIN products p ON p.key = c.key LEFT JOIN pushes s ON s.user_id = c.user_id`,
  )
    .bind(limit)
    .all<Waiting>();
  const retry = new Set<number>();
  let sent = 0;
  await Promise.all(
    results.slice(0, 40).map(async (row) => {
      if (!row.endpoint) return;
      const product = JSON.parse(row.data) as Product;
      const answer = await send(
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
      if (answer === 'sent') sent++;
      else if (answer === 'gone')
        await env.DB.prepare('DELETE FROM pushes WHERE endpoint = ?').bind(row.endpoint).run();
      else retry.add(row.id);
    }),
  );
  const done = [...new Set(results.map((row) => row.id))].filter((id) => !retry.has(id));
  const steps = done.map((id) => env.DB.prepare('UPDATE catches SET sent = 1 WHERE id = ?').bind(id));
  if (retry.size)
    steps.push(env.DB.prepare('UPDATE catches SET sent = 1 WHERE sent = 0 AND at < ?').bind(Date.now() - 3_600_000));
  if (steps.length) await env.DB.batch(steps);
  return sent;
}
