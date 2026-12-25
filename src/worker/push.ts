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
const SERVICES = /^fcm\.googleapis\.com$|\.(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
/** Only the browsers' own push services, so nobody can point our Worker at another address. */
export const isPushAddress = (endpoint: string): boolean => {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && SERVICES.test(url.hostname);
  } catch {
    return false;
  }
};

interface Device {
  endpoint: string;
  p256dh: string;
  auth: string;
}
interface Message {
  title: string;
  body: string;
  url: string;
  tag: string;
  image?: string;
}
type Answer = 'sent' | 'gone' | 'failed';
/** Locks a message so that only one browser can read it. This is the part that takes processor time. */
async function lock(env: Bindings, to: Device, message: Message): Promise<RequestInit | null> {
  if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE) return null;
  try {
    return (await buildPushPayload(
      { data: { ...message }, options: { ttl: 86_400, urgency: 'high' } },
      { endpoint: to.endpoint, expirationTime: null, keys: { p256dh: to.p256dh, auth: to.auth } },
      { subject: env.ORIGIN, publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE },
    )) as RequestInit;
  } catch (error) {
    console.warn('push not locked', String(error));
    return null;
  }
}
async function post(endpoint: string, letter: RequestInit | null): Promise<Answer> {
  if (!letter) return 'failed';
  try {
    const answer = await fetch(endpoint, { ...letter, signal: AbortSignal.timeout(8000) });
    await answer.body?.cancel();
    if (answer.status === 404 || answer.status === 410) return 'gone';
    if (!answer.ok) console.warn('push refused', answer.status);
    return answer.ok ? 'sent' : 'failed';
  } catch (error) {
    console.warn('push failed', String(error));
    return 'failed';
  }
}
export const send = async (env: Bindings, to: Device, message: Message): Promise<Answer> =>
  post(to.endpoint, await lock(env, to, message));

/** Locking one message takes one or two milliseconds, and the free plan gives a run ten. Whoever has more devices than this gets a run alone. */
const MOST_AT_ONCE = 4,
  /** A browser that refuses this often in a row isn't coming back. */
  GIVE_UP = 10,
  KEEP_TRYING = 3_600_000;
/** For one person. All of them have to fit in one run. */
export const MOST_DEVICES = 5;

/**
 * Sends what hasn't been sent yet, a few at a time. One device hearing it is enough to call it sent:
 * trying again for a broken one would repeat it on the others. If none could be reached, we try again for an hour.
 * Whoever has no notifications sees it in their list, and devices that failed lately go last, so neither holds up the rest.
 *
 * The order matters. Every try counts as failed until it works, so if a run is stopped halfway, others go first next time.
 * Messages are marked as sent before they go out, so whatever happens next, nobody hears the same thing twice.
 *
 * Returns how many devices it tried.
 */
export async function sendWaiting(
  env: Bindings,
  /** Also tries people again whose devices all failed the last time. */
  again = true,
  limit = MOST_AT_ONCE,
): Promise<number> {
  const waiting = await whoWaits(env, again, limit);
  if (!waiting.length) return 0;
  await env.DB.prepare('UPDATE pushes SET failures = failures + 1 WHERE endpoint IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(waiting.map(({ endpoint }) => endpoint)))
    .run();
  const letters = await Promise.all(waiting.map((row) => lock(env, row, news(row)))),
    { results: ours } = await env.DB.prepare(
      'UPDATE catches SET sent = 1 WHERE sent = 0 AND id IN (SELECT value FROM json_each(?)) RETURNING id',
    )
      .bind(JSON.stringify([...new Set(waiting.map(({ id }) => id))]))
      .all<{ id: number }>(),
    mine = new Set(ours.map(({ id }) => id)), // another run may have taken some of them
    answers = await Promise.all(
      waiting.map(async (row, i) => ({
        ...row,
        answer: mine.has(row.id) ? await post(row.endpoint, letters[i]!) : null,
      })),
    );
  const steps = answers.flatMap(({ endpoint, answer }) => {
    if (answer === 'gone') return [env.DB.prepare('DELETE FROM pushes WHERE endpoint = ?').bind(endpoint)];
    if (answer === 'sent') return [env.DB.prepare('UPDATE pushes SET failures = 0 WHERE endpoint = ?').bind(endpoint)];
    if (answer === null)
      return [env.DB.prepare('UPDATE pushes SET failures = MAX(0, failures - 1) WHERE endpoint = ?').bind(endpoint)];
    return [];
  });
  for (const id of mine) {
    const theirs = answers.filter((row) => row.id === id),
      heard = theirs.some(({ answer }) => answer === 'sent'),
      failed = theirs.some(({ answer }) => answer === 'failed');
    if (!heard && failed && theirs[0]!.at > Date.now() - KEEP_TRYING)
      steps.push(env.DB.prepare('UPDATE catches SET sent = 0 WHERE id = ?').bind(id));
  }
  steps.push(env.DB.prepare('DELETE FROM pushes WHERE failures >= ?').bind(GIVE_UP));
  // Without this write, someone whose phone didn't answer would never be told, so it gets a second chance
  await env.DB.batch(steps).catch(() => env.DB.batch(steps));
  return waiting.length;
}
/** The devices to tell now. All devices of one person go together. */
async function whoWaits(env: Bindings, again: boolean, limit: number): Promise<Waiting[]> {
  await env.DB.prepare(
    'UPDATE catches SET sent = 1 WHERE sent = 0 AND user_id NOT IN (SELECT user_id FROM pushes)',
  ).run();
  const { results } = await env.DB.prepare(
    `WITH next AS (
       SELECT id, key, price, user_id, at, (SELECT MIN(failures) FROM pushes WHERE user_id = catches.user_id) AS failures
       FROM catches WHERE sent = 0 AND (?2 OR failures = 0) ORDER BY failures, at LIMIT ?1
     )
     SELECT c.id, c.key, c.price, c.at, p.data, s.endpoint, s.p256dh, s.auth FROM next c
     JOIN products p ON p.key = c.key JOIN pushes s ON s.user_id = c.user_id ORDER BY c.failures, c.at, c.id`,
  )
    .bind(limit, again ? 1 : 0)
    .all<Waiting>();
  const now: Waiting[] = [];
  for (const rows of Map.groupBy(results, ({ id }) => id).values()) {
    if (now.length && now.length + rows.length > MOST_AT_ONCE) break;
    now.push(...rows);
  }
  return now;
}
function news({ id, key, price, data }: Waiting): Message {
  const { name, shopName, image } = JSON.parse(data) as Product;
  return {
    title: `It's ${rupees(price)} now`,
    body: `${name.slice(0, 90)} at ${shopName} reached your price.`,
    url: `/p/${key}`,
    tag: `catch-${id}`,
    ...(image && { image }),
  };
}
