import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { calendar, today } from '../../src/shared/days';
import type { ListView, Me, ProductView } from '../../src/shared/types';
import type { Bindings } from '../../src/worker/env';
import { getProduct } from '../../src/worker/products';
import { checkTracked } from '../../src/worker/watching';
import { listing, Visitor } from './world';

const bindings = env as unknown as Bindings;
const visitor = () => new Visitor((url, init) => SELF.fetch(url, init));
const KEY = '63-1001';
/** What a removal hands back, so it can be undone. */
type Gone = { was: object; id: number };
const list = async (who: Visitor) => (await who.ask<ListView>('/list')).data;

/** Someone opens a product at ₹1,000 and asks to hear at ₹800. */
async function tracking(target = 800): Promise<Visitor> {
  const who = visitor();
  await who.ask(`/products/${KEY}`);
  expect((await who.ask(`/list/${KEY}`, { method: 'PUT', body: { target } })).status).toBe(200);
  return who;
}
beforeEach(() => listing(KEY, { name: 'Test Kettle 1.5 L', price: 1000 }));

describe('looking around', () => {
  it('shows a product with an answer, and makes no account', async () => {
    const who = visitor();
    const { data } = await who.ask<ProductView>(`/products/${KEY}`);
    expect(data).toMatchObject({
      product: { name: 'Test Kettle 1.5 L', price: 1000 },
      verdict: { answer: 'buy' },
      stale: false,
    });
    expect(who.cookie).toBe('');
    expect((await who.ask<Me>('/me')).data.signedIn).toBe(false);
  });
  it('counts the same days in the answer as in the picture', async () => {
    const now = today();
    listing('63-1003', {
      name: 'Test Toaster 2 Slice',
      price: 900,
      history: [
        [now - 70, now - 30, 1000],
        [now - 20, now - 7, 950],
      ],
    });
    listing('63-1004', { name: 'Test Blender 500 W', price: 900, history: [[now - 90, now - 16, 1000]] });
    const see = async (key: string) => (await visitor().ask<ProductView>(`/products/${key}`)).data;
    const { product, verdict } = await see('63-1003');
    expect(verdict).toMatchObject({
      days: calendar(product.history, now).filter(Boolean).length,
      gaps: true,
      answer: 'buy',
    });
    // Our own reading of today doesn't make up for a record that stopped two weeks ago
    expect((await see('63-1004')).verdict).toMatchObject({ answer: 'unsure', old: true, seen: now - 16 });
  });
  it("doesn't call an old record today's price", async () => {
    const now = today();
    listing('63-1005', { name: 'Test Juicer 500 W', price: 900, history: [[now - 150, now - 40, 1000]] });
    const { product, verdict } = (await visitor().ask<ProductView>('/products/63-1005')).data;
    expect(verdict).toMatchObject({ answer: 'unsure', old: true, seen: now - 40 });
    expect(product.history).toEqual([[now - 150, now - 40, 1000]]);
  });
  it('wants to see a very steep fall twice before it says buy', async () => {
    const now = today(),
      key = '63-1006',
      see = () => getProduct(bindings, key);
    listing(key, { name: 'Test Phone 128 GB', price: 69_900 });
    expect(await see()).toMatchObject({ doubted: false, verdict: { answer: 'buy' } });
    const later = () => bindings.DB.prepare('UPDATE products SET checked_at = 0, doubt_at = doubt_at - 660000').run();
    await later();
    listing(key, { name: 'Test Phone 128 GB', price: 699, history: [[now - 99, now - 1, 69_900]] });
    const first = await see();
    expect(first).toMatchObject({ doubted: true, product: { price: 699 }, verdict: { answer: 'unsure' } });
    expect(first.product.history).toEqual([[now - 99, now - 1, 69_900]]); // and it isn't the lowest price either
    await later();
    expect(await see()).toMatchObject({ doubted: false, verdict: { answer: 'buy', low: 699 } });
  });
  it('says so when a product is unknown', async () => {
    expect((await visitor().ask('/products/63-999')).status).toBe(404);
    expect((await visitor().ask('/products/nonsense')).status).toBe(404);
  });
});

describe('tracking', () => {
  it('makes an account the first time something is saved', async () => {
    const who = await tracking();
    expect(who.cookie).toMatch(/^prawl=/);
    expect((await list(who)).watches).toMatchObject([{ key: KEY, price: 1000, target: 800, caught: false }]);
  });
  it('refuses a target that is already reached', async () => {
    const who = visitor();
    await who.ask(`/products/${KEY}`);
    expect((await who.ask(`/list/${KEY}`, { method: 'PUT', body: { target: 1000 } })).status).toBe(400);
  });
  it('makes no account for a save it refuses', async () => {
    const who = visitor();
    await who.ask(`/products/${KEY}`);
    expect((await who.ask(`/list/${KEY}`, { method: 'PUT', body: { target: 1000 } })).status).toBe(400);
    expect((await who.ask('/list/63-9999', { method: 'PUT', body: { target: 10 } })).status).toBe(404);
    expect(who.cookie).toBe('');
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())!.n).toBe(0);
  });
  it('keeps lists apart', async () => {
    listing('63-1002', { name: 'Another Kettle 2 L', price: 500 });
    const one = await tracking(),
      two = visitor();
    await two.ask('/products/63-1002');
    await two.ask('/list/63-1002', { method: 'PUT', body: { target: 400 } });
    expect((await list(one)).watches.map((watch) => watch.key)).toEqual([KEY]);
    expect((await list(two)).watches.map((watch) => watch.key)).toEqual(['63-1002']);
    expect((await list(visitor())).watches).toHaveLength(0);
  });
});

describe('a price drop', () => {
  it('is told once, and only once', async () => {
    const who = await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 790 });
    expect(await checkTracked(bindings, 5)).toMatchObject({ checked: 1, caught: 1 });
    expect(await checkTracked(bindings, 5)).toMatchObject({ checked: 1, caught: 0 });
    const { watches, catches } = await list(who);
    expect(watches[0]).toMatchObject({ price: 790, caught: true });
    expect(catches).toMatchObject([{ price: 790, target: 800, unread: true }]);
    expect((await who.ask<Me>('/me')).data.unread).toBe(1);
    await who.ask('/catches/read', { method: 'POST' });
    expect((await who.ask<Me>('/me')).data.unread).toBe(0);
  });
  it('can be waited for again', async () => {
    const who = await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 790 });
    await checkTracked(bindings, 5);
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 950 });
    await checkTracked(bindings, 5);
    expect((await list(who)).watches[0]).toMatchObject({ price: 950, caught: true });
    await who.ask(`/list/${KEY}`, { method: 'PUT', body: { target: 800 } });
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 780 });
    expect((await checkTracked(bindings, 5)).caught).toBe(1);
  });
  it("isn't told, or called ready, while it's sold out", async () => {
    const who = await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 700, inStock: 0 });
    expect(await checkTracked(bindings, 5)).toMatchObject({ checked: 1, caught: 0 });
    const [watch] = (await list(who)).watches;
    expect(watch).toMatchObject({ price: 700, inStock: false, caught: false });
    expect(Date.now() - watch!.checkedAt).toBeLessThan(60_000);
  });
  it('says where it already costs less', async () => {
    const who = await tracking(),
      offer = { shop: 'JioMart', price: 760, url: 'https://www.jiomart.com/p/1', name: 'Test Kettle', used: false };
    const sell = (more: object) =>
      env.DB.prepare("UPDATE products SET data = json_set(data, '$.offers', json(?)) WHERE key = ?")
        .bind(JSON.stringify([{ ...offer, ...more }]), KEY)
        .run();
    expect((await list(who)).watches[0]!.elsewhere).toBeNull();
    await sell({ same: true, known: true });
    expect((await list(who)).watches[0]!.elsewhere).toEqual({ shop: 'JioMart', price: 760 });
    await sell({ same: false, known: true });
    expect((await list(who)).watches[0]!.elsewhere).toBeNull();
  });
  it('comes back as it was when a removal is undone', async () => {
    const who = await tracking();
    await who.ask(`/list/${KEY}`, { method: 'PATCH', body: { paused: true } });
    const before = await list(who),
      { was } = (await who.ask<Gone>(`/list/${KEY}`, { method: 'DELETE' })).data;
    expect((await list(who)).watches).toHaveLength(0);
    expect((await who.ask('/list/undo', { method: 'POST', body: { was } })).status).toBe(200);
    expect(await list(who)).toEqual(before);
    // Asking for a price again always wakes it up
    await who.ask(`/list/${KEY}`, { method: 'PUT', body: { target: 700 } });
    expect((await list(who)).watches[0]).toMatchObject({ target: 700, start: 1000, paused: false });
  });
  it("isn't put back wrongly by a page from before undo knew everything", async () => {
    const who = await tracking();
    await who.ask(`/list/${KEY}`, { method: 'DELETE' });
    const old = { target: 700, start: 1000, paused: true };
    expect((await who.ask(`/list/${KEY}`, { method: 'PUT', body: old })).status).toBe(400);
    expect((await list(who)).watches).toHaveLength(0);
  });
  it("comes back when it's ready to buy, and isn't told again", async () => {
    const who = await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 790 });
    await checkTracked(bindings, 5);
    const before = await list(who),
      { was } = (await who.ask<Gone>(`/list/${KEY}`, { method: 'DELETE' })).data;
    await who.ask('/list/undo', { method: 'POST', body: { was } });
    expect(await list(who)).toEqual(before);
    expect(before.watches[0]).toMatchObject({ price: 790, target: 800, caught: true });
    expect((await checkTracked(bindings, 5)).caught).toBe(0);
  });
  it('only comes back if it was there, once, and to the same list', async () => {
    const who = await tracking(),
      other = await tracking(),
      undo = (visitor: Visitor, was: object) => visitor.ask('/list/undo', { method: 'POST', body: { was } }),
      { was } = (await who.ask<Gone>(`/list/${KEY}`, { method: 'DELETE' })).data;
    expect((await undo(who, { ...was, target: 5000 })).status).toBe(409);
    expect((await undo(other, was)).status).toBe(409);
    expect((await undo(visitor(), was)).status).toBe(401);
    expect((await undo(who, was)).status).toBe(200);
    await who.ask(`/list/${KEY}`, { method: 'PUT', body: { target: 700 } });
    expect((await undo(who, was)).status).toBe(409);
    expect((await list(who)).watches[0]!.target).toBe(700);
  });
  it('stays quiet above the target', async () => {
    await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 801 });
    expect(await checkTracked(bindings, 5)).toMatchObject({ checked: 1, caught: 0 });
  });
  it('that looks like a mistake has to be seen twice', async () => {
    const who = await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 99 });
    expect((await checkTracked(bindings, 5)).caught).toBe(0);
    expect((await list(who)).watches[0]!.price).toBe(1000);
    // A minute later the price source would still hand us the same page
    expect((await checkTracked(bindings, 5)).caught).toBe(0);
    await env.DB.prepare('UPDATE products SET doubt_at = doubt_at - 600000').run();
    expect((await checkTracked(bindings, 5)).caught).toBe(1);
  });
  it('that was a mistake is forgotten', async () => {
    const who = await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 99 });
    await checkTracked(bindings, 5);
    await env.DB.prepare('UPDATE products SET doubt_at = doubt_at - 600000').run();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 1000 });
    await checkTracked(bindings, 5);
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 99 });
    expect((await checkTracked(bindings, 5)).caught).toBe(0);
    expect((await list(who)).catches).toHaveLength(0);
  });
  it('means nothing while out of stock', async () => {
    await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 700, inStock: 0 });
    expect((await checkTracked(bindings, 5)).caught).toBe(0);
  });
  it('is ignored while paused, and noticed again after', async () => {
    const who = await tracking();
    await who.ask(`/list/${KEY}`, { method: 'PATCH', body: { paused: true } });
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 700 });
    expect((await checkTracked(bindings, 5)).checked).toBe(0);
    await who.ask(`/list/${KEY}`, { method: 'PATCH', body: { paused: false } });
    expect((await checkTracked(bindings, 5)).caught).toBe(1);
  });
});

describe('moving a list', () => {
  const code = async (who: Visitor) => (await who.ask<{ code: string }>('/move', { method: 'POST' })).data.code;

  it('works with a code, once', async () => {
    const phone = await tracking(),
      laptop = visitor(),
      stranger = visitor(),
      secret = await code(phone);
    expect((await laptop.ask('/move/use', { method: 'POST', body: { code: secret } })).status).toBe(200);
    expect((await list(laptop)).watches).toHaveLength(1);
    expect((await stranger.ask('/move/use', { method: 'POST', body: { code: secret } })).status).toBe(404);
    expect((await phone.ask<Me>('/me')).data.devices).toBe(2);
  });
  it('brings along what was already saved', async () => {
    listing('63-1002', { name: 'Another Kettle 2 L', price: 500 });
    const phone = await tracking(),
      laptop = visitor();
    await laptop.ask('/products/63-1002');
    await laptop.ask('/list/63-1002', { method: 'PUT', body: { target: 400 } });
    await laptop.ask('/move/use', { method: 'POST', body: { code: await code(phone) } });
    expect((await list(phone)).watches.map((watch) => watch.key).sort()).toEqual([KEY, '63-1002']);
  });
  it('leaves the old list alone when another device still uses it', async () => {
    listing('63-1002', { name: 'Another Kettle 2 L', price: 500 });
    const phone = await tracking(),
      laptop = visitor(),
      partner = visitor();
    await laptop.ask('/move/use', { method: 'POST', body: { code: await code(phone) } });
    await partner.ask('/products/63-1002');
    await partner.ask('/list/63-1002', { method: 'PUT', body: { target: 400 } });
    await laptop.ask('/move/use', { method: 'POST', body: { code: await code(partner) } });
    expect((await list(phone)).watches.map((watch) => watch.key)).toEqual([KEY]);
    expect((await list(laptop)).watches.map((watch) => watch.key).sort()).toEqual([KEY, '63-1002']);
    expect((await phone.ask<Me>('/me')).data.devices).toBe(1);
  });
  it('takes a copy of the savings too, but never twice', async () => {
    const buy = (who: Visitor, price: number) =>
      who.ask('/purchases', { method: 'POST', body: { key: KEY, name: 'Test Kettle', price, usual: 1000 } });
    const phone = await tracking(),
      laptop = visitor(),
      partner = await tracking();
    await buy(phone, 900);
    await buy(partner, 950);
    await laptop.ask('/move/use', { method: 'POST', body: { code: await code(phone) } });
    await laptop.ask('/move/use', { method: 'POST', body: { code: await code(partner) } });
    expect([(await list(phone)).saved, (await list(laptop)).saved]).toEqual([100, 150]);
    // The last device on the old list follows, with a purchase that is here already
    await phone.ask('/move/use', { method: 'POST', body: { code: await code(partner) } });
    expect(await list(phone)).toMatchObject({ saved: 150, purchases: [{}, {}] });
  });
  it('stops working after ten minutes', async () => {
    const phone = await tracking(),
      secret = await code(phone);
    await env.DB.prepare('UPDATE tickets SET expires_at = ?')
      .bind(Date.now() - 1)
      .run();
    expect((await visitor().ask('/move/use', { method: 'POST', body: { code: secret } })).status).toBe(404);
  });
});

describe('buying', () => {
  it('counts two quick taps once, and a second one later again', async () => {
    const who = await tracking(),
      body = { key: KEY, name: 'Test Kettle', price: 900, usual: 1000 },
      buy = () => who.ask('/purchases', { method: 'POST', body });
    await Promise.all([buy(), buy()]);
    expect(await list(who)).toMatchObject({ saved: 100, watches: [] });
    await env.DB.prepare('UPDATE purchases SET at = at - 6000').run();
    await buy();
    expect((await list(who)).saved).toBe(200);
  });
  it('can be taken back, and then the product is watched as before', async () => {
    const who = await tracking();
    listing(KEY, { name: 'Test Kettle 1.5 L', price: 790 });
    await checkTracked(bindings, 5);
    const before = await list(who),
      body = { key: KEY, name: 'Test Kettle', price: 790, usual: 1000 },
      { was, id } = (await who.ask<Gone>('/purchases', { method: 'POST', body })).data;
    expect(await list(who)).toMatchObject({ saved: 210, watches: [] });
    expect((await who.ask('/list/undo', { method: 'POST', body: { was, purchase: id } })).status).toBe(200);
    expect(await list(who)).toEqual(before);
  });
});

describe('leaving', () => {
  it('deletes everything when asked', async () => {
    const who = await tracking();
    await who.ask('/purchases', { method: 'POST', body: { key: KEY, name: 'Test Kettle', price: 900, usual: 1000 } });
    expect((await list(who)).saved).toBe(100);
    await who.ask('/forget', { method: 'POST', body: { sure: true } });
    for (const table of ['users', 'sessions', 'watches', 'purchases', 'catches', 'pushes'])
      expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n).toBe(0);
  });
  it('needs a clear yes', async () => {
    const who = await tracking();
    expect((await who.ask('/forget', { method: 'POST' })).status).toBe(400);
    expect((await list(who)).watches).toHaveLength(1);
  });
});

describe('other sites', () => {
  it("can't change anything", async () => {
    const who = await tracking(),
      body = { target: 1 };
    const foreign = await who.ask(`/list/${KEY}`, { method: 'PUT', body, headers: { origin: 'https://evil.example' } });
    const form = await who.ask(`/list/${KEY}`, { method: 'PUT', body, headers: { 'content-type': 'text/plain' } });
    expect([foreign.status, form.status]).toEqual([403, 403]);
    expect((await list(who)).watches[0]!.target).toBe(800);
  });
  it("can't be used as notification addresses", async () => {
    const who = await tracking(),
      keys = { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) };
    const put = (endpoint: string) => who.ask('/push', { method: 'POST', body: { endpoint, keys } });
    expect((await put('https://fcm.googleapis.com/fcm/send/abc')).status).toBe(200);
    expect((await put('https://updates.push.services.mozilla.com/wpush/v2/abc')).status).toBe(200);
    expect((await put('https://web.push.apple.com/abc')).status).toBe(200);
    expect((await put('https://wns2-pn1p.notify.windows.com/w/?token=abc')).status).toBe(200);
    expect((await put('https://storage.googleapis.com/bucket/hook')).status).toBe(400);
    expect((await put('https://evil.example/hook')).status).toBe(400);
    expect((await put('https://googleapis.com.evil.example/hook')).status).toBe(400);
  });
});
