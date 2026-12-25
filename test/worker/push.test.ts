import { env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { hunt } from '../../src/worker/deals';
import type { Bindings } from '../../src/worker/env';
import { sendWaiting } from '../../src/worker/push';
import { checkTracked } from '../../src/worker/watching';
import { asked, listing, publish, Visitor } from './world';

const visitor = () => new Visitor((url, init) => SELF.fetch(url, init));
const KEY = '63-1001',
  AT = 'https://fcm.googleapis.com/fcm/send/';
const text = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
let bindings: Bindings, keys: { p256dh: string; auth: string };
beforeAll(async () => {
  const pair = async () =>
    (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const raw = async (key: CryptoKey) => text((await crypto.subtle.exportKey('raw', key)) as ArrayBuffer),
    ours = await pair(),
    theirs = await pair();
  bindings = {
    ...(env as unknown as Bindings),
    VAPID_PUBLIC: await raw(ours.publicKey),
    VAPID_PRIVATE: ((await crypto.subtle.exportKey('jwk', ours.privateKey)) as JsonWebKey).d!,
  };
  keys = { p256dh: await raw(theirs.publicKey), auth: text(crypto.getRandomValues(new Uint8Array(16)).buffer) };
});

/** Someone who waits for the kettle, and is told on these devices. */
async function waiting(...devices: string[]): Promise<Visitor> {
  const who = visitor();
  listing(KEY, { name: 'Test Kettle 1.5 L', price: 1000 });
  await who.ask(`/products/${KEY}`);
  await who.ask(`/list/${KEY}`, { method: 'PUT', body: { target: 800 } });
  for (const device of devices)
    expect((await who.ask('/push', { method: 'POST', body: { endpoint: AT + device, keys } })).status).toBe(200);
  return who;
}
async function drop(): Promise<void> {
  listing(KEY, { name: 'Test Kettle 1.5 L', price: 700 });
  await checkTracked(bindings, 5);
}
const heard = (device: string) => asked.filter((url) => url === AT + device).length;
const works = (...devices: string[]) => {
  for (const device of devices) publish(AT + device, () => new Response(null, { status: 201 }));
};
const count = async (table: string) =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

describe('notifications', () => {
  it('reach every device once', async () => {
    works('phone', 'laptop');
    await waiting('phone', 'laptop');
    await drop();
    expect(await sendWaiting(bindings)).toBe(2);
    expect(await sendWaiting(bindings)).toBe(0);
    expect([heard('phone'), heard('laptop')]).toEqual([1, 1]);
  });
  it("aren't repeated because another device is broken", async () => {
    works('phone');
    publish(`${AT}old`, () => new Response(null, { status: 403 }));
    await waiting('phone', 'old');
    await drop();
    for (let i = 0; i < 5; i++) await sendWaiting(bindings);
    expect([heard('phone'), heard('old')]).toEqual([1, 1]);
  });
  it('are tried again when nothing got through', async () => {
    publish(`${AT}phone`, () => new Response(null, { status: 500 }));
    await waiting('phone');
    await drop();
    await sendWaiting(bindings);
    expect(heard('phone')).toBe(1);
    works('phone');
    await sendWaiting(bindings);
    await sendWaiting(bindings);
    expect(heard('phone')).toBe(2);
  });
  it('are never repeated when we could not write down that they went out', async () => {
    works('phone');
    publish(`${AT}old`, () => new Response(null, { status: 500 }));
    await waiting('phone', 'old');
    await drop();
    const broken = {
      prepare: (sql: string) => env.DB.prepare(sql),
      batch: () => Promise.reject(new Error('the database is away')),
    } as unknown as D1Database;
    for (let i = 0; i < 4; i++) await sendWaiting({ ...bindings, DB: broken }).catch(() => {});
    expect(heard('phone')).toBe(1);
  });
  it('let others go first after a run that was cut off', async () => {
    works('heavy', 'light');
    await waiting('heavy');
    await waiting('light');
    await drop();
    await env.DB.prepare(
      'UPDATE catches SET at = at - 1000 WHERE user_id = (SELECT user_id FROM pushes WHERE endpoint = ?)',
    )
      .bind(`${AT}heavy`)
      .run();
    const cut = {
      prepare: (sql: string) => {
        if (sql.startsWith('UPDATE catches SET sent = 1 WHERE sent = 0 AND id')) throw new Error('out of time');
        return env.DB.prepare(sql);
      },
    } as unknown as D1Database;
    await sendWaiting({ ...bindings, DB: cut }, false, 1).catch(() => {});
    await sendWaiting(bindings, false, 1);
    expect([heard('heavy'), heard('light')]).toEqual([0, 1]);
    await sendWaiting(bindings, true, 1);
    expect(heard('heavy')).toBe(1);
    expect(await env.DB.prepare('SELECT SUM(failures) AS n FROM pushes').first('n')).toBe(0);
  });
  it('are not sent twice by two runs at once', async () => {
    works('phone');
    await waiting('phone');
    await drop();
    await Promise.all([sendWaiting(bindings), sendWaiting(bindings), sendWaiting(bindings)]);
    expect(heard('phone')).toBe(1);
  });
  it('go out within a minute or two, and only bother a broken device every five', async () => {
    publish(`${AT}broken`, () => new Response(null, { status: 500 }));
    works('fine');
    await waiting('broken');
    await waiting('fine');
    await drop();
    await hunt(bindings, 1);
    await env.DB.prepare('UPDATE catches SET sent = 0 WHERE user_id = (SELECT user_id FROM pushes WHERE endpoint = ?)')
      .bind(`${AT}fine`)
      .run();
    for (const minute of [2, 3, 4]) await hunt(bindings, minute);
    expect([heard('broken'), heard('fine')]).toEqual([1, 2]);
    await hunt(bindings, 6);
    expect(heard('broken')).toBe(2);
  });
  it('forget a browser that said goodbye, or that refuses again and again', async () => {
    publish(`${AT}gone`, () => new Response(null, { status: 410 }));
    publish(`${AT}stubborn`, () => new Response(null, { status: 403 }));
    await waiting('gone', 'stubborn');
    await drop();
    await sendWaiting(bindings);
    expect(await count('pushes')).toBe(1);
    for (let i = 0; i < 12; i++) await sendWaiting(bindings);
    expect(await count('pushes')).toBe(0);
  });
  it("leave nobody out when there's a crowd", async () => {
    const people = Array.from({ length: 6 }, (_, person) =>
      Array.from({ length: 5 }, (_, device) => `p${person}-d${device}`),
    );
    works(...people.flat());
    for (const devices of people) await waiting(...devices);
    await drop();
    let sent = 0;
    for (let i = 0; i < 6; i++) {
      const before = asked.length;
      sent += await sendWaiting(bindings);
      expect(asked.length - before).toBeLessThanOrEqual(5); // a run has very little time, but nobody is cut in two
    }
    expect(sent).toBe(30);
  });
  it('still go out after an hour if nobody got round to them, however many broken devices there are', async () => {
    for (let i = 0; i < 4; i++) {
      publish(`${AT}broken${i}`, () => new Response(null, { status: 500 }));
      await waiting(`broken${i}`);
    }
    works('late');
    await waiting('late');
    await waiting(); // has no notifications, and needn't be waited for
    await drop();
    await env.DB.prepare('UPDATE catches SET at = at - 4000000').run();
    await sendWaiting(bindings, true, 2); // tried, and given up after an hour
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM catches WHERE sent = 0').first('n')).toBe(3);
    for (let i = 0; i < 2; i++) await sendWaiting(bindings, true, 2);
    expect(heard('late')).toBe(1);
  });
  it('go to the working devices first', async () => {
    publish(`${AT}broken`, () => new Response(null, { status: 500 }));
    works('fine');
    await waiting('broken');
    await waiting('fine');
    await drop();
    await sendWaiting(bindings, true, 1);
    await sendWaiting(bindings, true, 1);
    expect(heard('fine')).toBe(1);
  });
  it('end with signing out, for this device only', async () => {
    const who = await waiting('phone', 'laptop');
    expect((await who.ask('/sign-out', { method: 'POST', body: { endpoint: `${AT}phone` } })).status).toBe(200);
    expect((await env.DB.prepare('SELECT endpoint FROM pushes').all()).results).toEqual([{ endpoint: `${AT}laptop` }]);
  });
  it('go to the five newest devices', async () => {
    const who = await waiting();
    for (let i = 0; i < 12; i++) {
      await who.ask('/push', { method: 'POST', body: { endpoint: `${AT}d${i}`, keys } });
      await env.DB.prepare('UPDATE pushes SET created_at = created_at - 1000').run();
    }
    expect(await count('pushes')).toBe(5);
    expect(await env.DB.prepare('SELECT 1 FROM pushes WHERE endpoint = ?').bind(`${AT}d11`).first()).not.toBeNull();
    expect(await env.DB.prepare('SELECT 1 FROM pushes WHERE endpoint = ?').bind(`${AT}d0`).first()).toBeNull();
  });
});
