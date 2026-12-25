import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { type Context, Hono } from 'hono';
import { z } from 'zod';
import { today } from '../shared/days';
import { bestFirst, betterWords } from '../shared/ranking';
import { shopForPos } from '../shared/shops';
import type { Hit, Me } from '../shared/types';
import { forget, moveCode, mustBe, needUser, redeem, signOut, switchTo, whoIs } from './account';
import { getSales } from './brands';
import { addScore, getGame, isOpen } from './daily';
import { getDeals, notice, oneOfEach } from './deals';
import { type App, Oops } from './env';
import { find } from './find';
import { home } from './home';
import { nearby } from './nearby';
import { readNote } from './notes';
import { create, createOptions, use, useOptions } from './passkeys';
import { getProduct, isKey } from './products';
import { isPushAddress, MOST_DEVICES, send } from './push';
import { restingUntil } from './rest';
import { type Example, getExamples, refreshExamples } from './showcase';
import { asHit, searchItems } from './sources/history';
import { addWatch, getList, priceAbove, putBack, removeWatch } from './watching';

type C = Context<App>;
const price = z.number().int().min(1).max(100_000_000),
  key = z.string().refine(isKey);
const isText = (v: unknown): boolean => typeof v === 'string';
async function body<T>(c: C, shape: z.ZodType<T>): Promise<T> {
  const read = shape.safeParse(await c.req.json().catch(() => null));
  if (!read.success) throw new Oops(400, { code: 'bad-input', error: "Something in that request wasn't right." });
  return read.data;
}
const slowDown = async (limit: RateLimit, c: C, weight = '') => {
  const { success } = await limit.limit({ key: `${home(c.req.header('cf-connecting-ip') ?? 'local')}${weight}` });
  if (!success) throw new Oops(429, { code: 'too-fast', error: "That's a lot at once. Give it a minute." });
};

export const api = new Hono<App>();

api.use(async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    // Other sites can't send JSON here without the browser asking first, and we never say yes
    const origin = c.req.header('origin');
    if (
      !c.req.header('content-type')?.startsWith('application/json') ||
      (origin && origin !== new URL(c.req.url).origin)
    )
      throw new Oops(403, { code: 'bad-input', error: 'That request came from another site.' });
    await slowDown(c.env.WRITES, c);
  }
  c.header('cache-control', 'no-store');
  await next();
});

/* Prices, open to everyone */
api.get('/find', async (c) => {
  await slowDown(c.env.LOOKUPS, c);
  const { key, url, shop } = await find(c.env, (c.req.query('q') ?? '').slice(0, 2000));
  // A shop's own page is read right here, because its address isn't part of the key
  if (url && shop) await getProduct(c.env, key, { url, shop: { id: shop.id, name: shop.name } });
  return c.json({ key });
});
api.get('/products/:key', async (c) => {
  await slowDown(c.env.LOOKUPS, c);
  const key = c.req.param('key');
  return c.json(
    await nearby(
      c,
      `product ${key}`,
      120,
      async () => {
        const view = await getProduct(c.env, key);
        if (!view.stale && !view.doubted)
          c.executionCtx.waitUntil(
            notice(c.env, view.product, view.verdict).catch((error) => console.error('notice', key, error)),
          );
        return view;
      },
      (view) => !view.stale,
    ),
  );
});
api.get('/search', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 120),
    pos = Number(c.req.query('shop')) || undefined;
  if (q.length < 2) return c.json({ hits: [] });
  await slowDown(c.env.LOOKUPS, c);
  const items = await searchItems(betterWords(q), pos && shopForPos(pos) ? pos : undefined);
  return c.json({
    hits: bestFirst(
      q,
      items.map(asHit).filter((hit): hit is Hit => !!hit),
    ),
  });
});
api.get('/examples', async (c) => {
  const isEnough = (examples: Example[]) => examples.length >= 3,
    examples = await nearby(c, `examples ${today()}`, 600, () => getExamples(c.env, today()), isEnough),
    enough = isEnough(examples);
  // On a brand new site, and after days without the price source
  if (!enough) c.executionCtx.waitUntil(refreshExamples(c.env, 4).catch((error) => console.error('examples', error)));
  c.header('cache-control', enough ? 'public, max-age=600' : 'no-store');
  return c.json({ examples });
});
api.get('/deals', async (c) => {
  c.header('cache-control', 'public, max-age=300');
  const few = c.req.query('few') !== undefined;
  return c.json(
    await nearby(
      c,
      few ? 'deals few' : 'deals',
      300,
      async () => {
        const all = await getDeals(c.env);
        return few ? { ...all, deals: oneOfEach(all.deals) } : all;
      },
      // Having nothing good enough for the home page is an answer too, and an expensive one to find out
      ({ deals, at }) => deals.length > 0 || (few && at > 0),
    ),
  );
});
api.get('/sales', async (c) => {
  c.header('cache-control', 'public, max-age=300');
  const few = c.req.query('few') !== undefined;
  return c.json(
    await nearby(
      c,
      few ? 'sales few' : 'sales',
      300,
      async () => {
        const all = await getSales(c.env);
        return few ? { ...all, sales: all.sales.slice(0, 8) } : all;
      },
      ({ sales }) => sales.length > 0,
    ),
  );
});
api.get('/daily', async (c) => {
  c.header('cache-control', 'public, max-age=120');
  return c.json(
    await nearby(
      c,
      `game ${today()}`,
      120,
      () => getGame(c.env),
      ({ rounds }) => rounds.length > 0,
    ),
  );
});
api.post('/daily', async (c) => {
  const { day, score } = await body(c, z.object({ day: z.number().int(), score: z.number().int().min(0).max(500) }));
  if (!(await isOpen(c.env, day)))
    throw new Oops(400, { code: 'bad-input', error: "That game is over. Today's is ready." });
  return c.json(await addScore(c.env, day, score));
});
api.get('/health', async (c) => {
  const [resting, round, hunt, deals] = await Promise.all([
      restingUntil(c.env),
      readNote<Record<string, unknown>>(c.env, 'round'),
      readNote<unknown>(c.env, 'hunt'),
      c.env.DB.prepare(
        "SELECT at, json_array_length(value, '$.deals') AS count, value ->> '$.known' AS known FROM notes WHERE name = 'deals'",
      ).first<{ at: number; count: number; known: number }>(),
    ]),
    failed = Object.entries({ ...round?.value, hunt: hunt?.value }).flatMap(([job, result]) =>
      String(result).startsWith('failed') ? [job] : [],
    );
  return c.json({
    ok: !!round && Date.now() - round.at < 20 * 60_000 && !failed.length && !resting,
    /** Until when we leave the price source alone, because it refused us or is down. */
    resting,
    failed,
    lastRound: round?.at ?? null,
    lastHunt: hunt?.at ?? null,
    lastDeals: deals?.at ?? null,
    deals: deals?.count ?? 0,
    known: deals?.known ?? 0,
    round: round?.value ?? null,
    hunt: hunt?.value ?? null,
  });
});

/* Your list, and everything below: this is where it starts to matter who is asking */
api.use(async (c, next) => {
  c.set('user', await whoIs(c));
  await next();
});
api.get('/me', async (c) => {
  const user = c.get('user'),
    nobody: Me = {
      signedIn: false,
      passkeys: 0,
      devices: 0,
      push: false,
      unread: 0,
      pushKey: c.env.VAPID_PUBLIC ?? '',
    };
  if (!user) return c.json(nobody);
  const row = await c.env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM passkeys WHERE user_id = ?1) AS passkeys, (SELECT COUNT(*) FROM sessions WHERE user_id = ?1) AS devices,
     (SELECT COUNT(*) FROM pushes WHERE user_id = ?1) AS pushes, (SELECT COUNT(*) FROM catches WHERE user_id = ?1 AND read_at IS NULL) AS unread`,
  )
    .bind(user.id)
    .first<{ passkeys: number; devices: number; pushes: number; unread: number }>();
  return c.json({
    ...nobody,
    signedIn: true,
    passkeys: row!.passkeys,
    devices: row!.devices,
    push: row!.pushes > 0,
    unread: row!.unread,
  } satisfies Me);
});
api.get('/list', async (c) => {
  const user = c.get('user');
  return c.json(user ? await getList(c.env, user.id) : { watches: [], catches: [], purchases: [], saved: 0 });
});
api.put('/list/:key', async (c) => {
  const { target } = await body(c, z.strictObject({ target: price })), // a page from before this update undoes with more than that
    id = c.req.param('key');
  if (!isKey(id)) throw new Oops(404, { code: 'not-found', error: "We couldn't find that product." });
  const start = await priceAbove(c.env, id, target), // first, so being refused doesn't leave an account behind
    user = await needUser(c);
  await addWatch(c.env, user.id, id, target, start);
  return c.json({ ok: true });
});
api.patch('/list/:key', async (c) => {
  const { paused } = await body(c, z.object({ paused: z.boolean() }));
  await c.env.DB.prepare('UPDATE watches SET paused = ? WHERE user_id = ? AND key = ?')
    .bind(paused ? 1 : 0, mustBe(c).id, c.req.param('key'))
    .run();
  return c.json({ ok: true });
});
api.delete('/list/:key', async (c) => {
  const { was } = await removeWatch(c.env, mustBe(c).id, c.req.param('key'));
  return c.json({ ok: true, was });
});
/** Undoes a removal, or a purchase that wasn't one. */
api.post('/list/undo', async (c) => {
  const time = z.number().int().min(0),
    { was, purchase } = await body(
      c,
      z.object({
        was: z.object({ key, start: price, target: price, paused: time, caught_at: time.nullable(), added_at: time }),
        purchase: time.optional(),
      }),
    );
  await putBack(c.env, mustBe(c).id, was, purchase);
  return c.json({ ok: true });
});
api.post('/catches/read', async (c) => {
  await c.env.DB.prepare('UPDATE catches SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
    .bind(Date.now(), mustBe(c).id)
    .run();
  return c.json({ ok: true });
});
api.post('/purchases', async (c) => {
  const buy = await body(c, z.object({ key, name: z.string().min(1).max(240), price, usual: price })),
    user = await needUser(c),
    had = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM purchases WHERE user_id = ?')
      .bind(user.id)
      .first<{ n: number }>();
  if ((had?.n ?? 0) >= 200)
    throw new Oops(409, { code: 'bad-input', error: 'Your savings jar is full. Remove something to make room.' });
  const { was, others } = await removeWatch(c.env, user.id, buy.key, [
    // Two quick taps are one purchase
    c.env.DB.prepare(
      `INSERT INTO purchases (user_id, key, name, price, usual, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE NOT EXISTS (SELECT 1 FROM purchases WHERE user_id = ?1 AND key = ?2 AND at > ?6 - 5000) RETURNING id`,
    ).bind(user.id, buy.key, buy.name, buy.price, buy.usual, Date.now()),
  ]);
  return c.json({ ok: true, was, id: (others[0]!.results[0] as { id: number } | undefined)?.id ?? null });
});
api.delete('/purchases/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM purchases WHERE user_id = ? AND id = ?')
    .bind(mustBe(c).id, Number(c.req.param('id')) || 0)
    .run();
  return c.json({ ok: true });
});

/* Keeping it and moving it */
api.post('/passkeys/new', async (c) => c.json(await createOptions(c)));
api.post('/passkeys', async (c) => {
  await create(
    c,
    await body(
      c,
      z.custom<RegistrationResponseJSON>((v) => isText((v as RegistrationResponseJSON)?.response?.attestationObject)),
    ),
  );
  return c.json({ ok: true });
});
api.post('/sign-in/options', async (c) => c.json(await useOptions(c)));
api.post('/sign-in', async (c) => {
  await use(
    c,
    await body(
      c,
      z.custom<AuthenticationResponseJSON>(
        (v) =>
          isText((v as AuthenticationResponseJSON)?.id) &&
          isText((v as AuthenticationResponseJSON).response?.signature),
      ),
    ),
  );
  return c.json({ ok: true });
});
api.post('/move', async (c) => c.json({ code: await moveCode(c.env, (await needUser(c)).id), minutes: 10 }));
api.post('/move/use', async (c) => {
  await slowDown(c.env.WRITES, c, ':move');
  const { code } = await body(c, z.object({ code: z.string().max(20) })),
    ticket = await redeem(c.env, 'move', code.toUpperCase().replace(/[^A-Z0-9]/g, ''));
  if (!ticket?.user)
    throw new Oops(404, {
      code: 'not-found',
      error: "That code has run out or isn't right. Make a new one on your other device.",
    });
  await switchTo(c, ticket.user);
  return c.json({ ok: true });
});
api.post('/sign-out', async (c) => {
  const { endpoint } = await body(c, z.object({ endpoint: z.string().max(1000).optional() }));
  await signOut(c, endpoint);
  return c.json({ ok: true });
});
api.post('/forget', async (c) => {
  await body(c, z.object({ sure: z.literal(true) }));
  await forget(c);
  return c.json({ ok: true });
});

/* Notifications */
const device = z.object({
  endpoint: z.string().max(1000).refine(isPushAddress),
  keys: z.object({ p256dh: z.string().min(80).max(100), auth: z.string().min(16).max(40) }),
});
api.post('/push', async (c) => {
  const { endpoint, keys } = await body(c, device),
    user = await needUser(c);
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO pushes (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = excluded.created_at, failures = 0`,
    ).bind(endpoint, user.id, keys.p256dh, keys.auth, Date.now()),
    c.env.DB.prepare(
      `DELETE FROM pushes WHERE user_id = ?1 AND endpoint NOT IN
       (SELECT endpoint FROM pushes WHERE user_id = ?1 ORDER BY created_at DESC LIMIT ?2)`,
    ).bind(user.id, MOST_DEVICES),
  ]);
  return c.json({ ok: true });
});
api.post('/push/test', async (c) => {
  const { endpoint } = await body(c, z.object({ endpoint: z.string().max(1000) })),
    row = await c.env.DB.prepare('SELECT endpoint, p256dh, auth FROM pushes WHERE endpoint = ? AND user_id = ?')
      .bind(endpoint, mustBe(c).id)
      .first<{ endpoint: string; p256dh: string; auth: string }>();
  if (!row) throw new Oops(404, { code: 'not-found', error: "This browser isn't set up for notifications." });
  return c.json({
    sent:
      (await send(c.env, row, {
        title: 'It works',
        body: "This is how you'll hear when a price drops.",
        url: '/list',
        tag: 'test',
      })) === 'sent',
  });
});
api.delete('/push', async (c) => {
  const { endpoint } = await body(c, z.object({ endpoint: z.string().max(1000) }));
  await c.env.DB.prepare('DELETE FROM pushes WHERE endpoint = ? AND user_id = ?').bind(endpoint, mustBe(c).id).run();
  return c.json({ ok: true });
});
