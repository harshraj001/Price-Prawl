import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { App, Bindings, User } from './env';
import { Oops } from './env';
import { digest, secret, spokenCode } from './secrets';

const COOKIE = 'prawl',
  YEAR = 365 * 86_400,
  DAY = 86_400_000;
type C = Context<App>;

/** Who is asking, or null for a first-time visitor. Reading the site never creates an account. */
export async function whoIs(c: C): Promise<User | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  const hash = await digest(token),
    row = await c.env.DB.prepare('SELECT user_id, seen_at FROM sessions WHERE hash = ?')
      .bind(hash)
      .first<{ user_id: string; seen_at: number }>();
  if (!row) return null;
  if (Date.now() - row.seen_at > DAY) {
    c.executionCtx.waitUntil(
      c.env.DB.prepare('UPDATE sessions SET seen_at = ? WHERE hash = ?').bind(Date.now(), hash).run(),
    );
    writeCookie(c, token);
  }
  return { id: row.user_id, session: hash };
}
function writeCookie(c: C, token: string): void {
  setCookie(c, COOKIE, token, { path: '/', httpOnly: true, secure: true, sameSite: 'Lax', maxAge: YEAR });
}

async function startSession(c: C, user: string, before: D1PreparedStatement[] = []): Promise<User> {
  const token = secret(),
    hash = await digest(token),
    now = Date.now();
  await c.env.DB.batch([
    ...before,
    c.env.DB.prepare('INSERT INTO sessions (hash, user_id, created_at, seen_at) VALUES (?, ?, ?, ?)').bind(
      hash,
      user,
      now,
      now,
    ),
  ]);
  writeCookie(c, token);
  return { id: user, session: hash };
}
/** Saving something is what makes an account. It has no name and no email, just this browser's cookie. */
export async function needUser(c: C): Promise<User> {
  const user = c.get('user');
  if (user) return user;
  const id = crypto.randomUUID(),
    made = await startSession(c, id, [
      c.env.DB.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').bind(id, Date.now()),
    ]);
  c.set('user', made);
  return made;
}
export function mustBe(c: C): User {
  const user = c.get('user');
  if (!user) throw new Oops(401, { code: 'signed-out', error: 'Your list is empty on this device.' });
  return user;
}

/** Moves this browser over to another list, and brings along anything saved here first. */
export async function switchTo(c: C, user: string): Promise<User> {
  const from = c.get('user');
  if (from?.id === user) return from;
  const moves: D1PreparedStatement[] = [];
  if (from) {
    const has = await c.env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM passkeys WHERE user_id = ?1) AS passkeys, (SELECT COUNT(*) FROM sessions WHERE user_id = ?1) AS devices`,
    )
      .bind(from.id)
      .first<{ passkeys: number; devices: number }>();
    if (!has?.passkeys && has?.devices === 1) {
      // Nobody else can reach the old list, so everything on it comes along. What an earlier visit copied is there already
      moves.push(
        c.env.DB.prepare(
          `DELETE FROM purchases WHERE user_id = ?2 AND EXISTS
           (SELECT 1 FROM purchases p WHERE p.user_id = ?1 AND p.key = purchases.key AND p.at = purchases.at)`,
        ).bind(user, from.id),
      );
      for (const table of ['watches', 'pushes', 'catches', 'purchases'])
        moves.push(c.env.DB.prepare(`UPDATE OR IGNORE ${table} SET user_id = ? WHERE user_id = ?`).bind(user, from.id));
      moves.push(c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(from.id));
    } else {
      // Someone still uses it on another device, or can come back with a passkey. They keep theirs, and this device takes a copy
      if (!has?.passkeys)
        moves.push(
          c.env.DB.prepare(
            `INSERT OR IGNORE INTO watches (user_id, key, start, target, paused, caught_at, added_at)
             SELECT ?, key, start, target, paused, caught_at, added_at FROM watches WHERE user_id = ?`,
          ).bind(user, from.id),
          c.env.DB.prepare(
            `INSERT INTO purchases (user_id, key, name, price, usual, at)
             SELECT ?1, key, name, price, usual, at FROM purchases old WHERE user_id = ?2 AND NOT EXISTS
             (SELECT 1 FROM purchases p WHERE p.user_id = ?1 AND p.key = old.key AND p.at = old.at)`,
          ).bind(user, from.id),
        );
      moves.push(c.env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(from.session));
    }
  }
  const now = await startSession(c, user, moves);
  c.set('user', now);
  return now;
}
export async function signOut(c: C, device = ''): Promise<void> {
  const user = c.get('user');
  if (user)
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(user.session),
      c.env.DB.prepare('DELETE FROM pushes WHERE endpoint = ? AND user_id = ?').bind(device, user.id),
    ]);
  deleteCookie(c, COOKIE, { path: '/', secure: true });
}
export async function forget(c: C): Promise<void> {
  await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(mustBe(c).id).run();
  deleteCookie(c, COOKIE, { path: '/', secure: true });
}

/** Tickets work once and run out quickly. */
type Ticket = 'move' | 'passkey' | 'undo';
export async function issue(
  env: Bindings,
  kind: Ticket,
  value: string,
  user: string | null,
  minutes: number,
): Promise<void> {
  await env.DB.prepare('INSERT OR REPLACE INTO tickets (hash, kind, user_id, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await digest(`${kind}:${value}`), kind, user, Date.now() + minutes * 60_000)
    .run();
}
export async function redeem(env: Bindings, kind: Ticket, value: string): Promise<{ user: string | null } | null> {
  const row = await env.DB.prepare('DELETE FROM tickets WHERE hash = ? AND kind = ? RETURNING user_id, expires_at')
    .bind(await digest(`${kind}:${value}`), kind)
    .first<{ user_id: string | null; expires_at: number }>();
  return row && row.expires_at > Date.now() ? { user: row.user_id } : null;
}
export async function moveCode(env: Bindings, user: string): Promise<string> {
  const code = spokenCode();
  await env.DB.prepare("DELETE FROM tickets WHERE user_id = ? AND kind = 'move'").bind(user).run();
  await issue(env, 'move', code, user, 10);
  return code;
}
