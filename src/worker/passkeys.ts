import type {
  AuthenticationResponseJSON,
  AuthenticatorTransport,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { Context } from 'hono';
import { issue, needUser, redeem, switchTo } from './account';
import { type App, Oops } from './env';
import { base64url } from './secrets';

/** Only loaded when someone uses a passkey, because it is large. */
const library = () => import('@simplewebauthn/server');
type C = Context<App>;
const site = (c: C) => ({ id: new URL(c.env.ORIGIN).hostname, origin: c.env.ORIGIN });
const refused = () => new Oops(400, { code: 'bad-input', error: "That passkey didn't work. Try again." });
/** The challenge is inside what the browser signed. We read it out, then check that we really issued it. */
const challengeIn = (clientData: string): string => {
  try {
    return String(
      (JSON.parse(atob(clientData.replace(/-/g, '+').replace(/_/g, '/'))) as { challenge?: unknown }).challenge ?? '',
    );
  } catch {
    return '';
  }
};

export async function createOptions(c: C) {
  const user = await needUser(c),
    { generateRegistrationOptions } = await library();
  const { results } = await c.env.DB.prepare('SELECT id, transports FROM passkeys WHERE user_id = ?')
    .bind(user.id)
    .all<{ id: string; transports: string }>();
  const options = await generateRegistrationOptions({
    rpName: 'Price-Prawl',
    rpID: site(c).id,
    userName: 'My Price-Prawl list',
    userDisplayName: 'My Price-Prawl list',
    userID: new TextEncoder().encode(user.id),
    attestationType: 'none',
    excludeCredentials: results.map((key) => ({
      id: key.id,
      transports: JSON.parse(key.transports) as AuthenticatorTransport[],
    })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  });
  await issue(c.env, 'passkey', options.challenge, user.id, 5);
  return options;
}
export async function create(c: C, response: RegistrationResponseJSON): Promise<void> {
  const challenge = challengeIn(response.response.clientDataJSON),
    ticket = await redeem(c.env, 'passkey', challenge),
    user = c.get('user');
  if (!ticket?.user || ticket.user !== user?.id) throw refused();
  const { verifyRegistrationResponse } = await library(),
    { id, origin } = site(c);
  const result = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: id,
    requireUserVerification: false,
  }).catch(() => null);
  if (!result?.verified) throw refused();
  const { credential } = result.registrationInfo;
  await c.env.DB.prepare(
    'INSERT INTO passkeys (id, user_id, public_key, counter, transports, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(
      credential.id,
      user.id,
      credential.publicKey,
      credential.counter,
      JSON.stringify(credential.transports ?? []),
      Date.now(),
    )
    .run();
}
export async function useOptions(c: C) {
  const { generateAuthenticationOptions } = await library();
  const options = await generateAuthenticationOptions({
    rpID: site(c).id,
    userVerification: 'preferred',
    challenge: base64url(crypto.getRandomValues(new Uint8Array(32))),
  });
  await issue(c.env, 'passkey', options.challenge, null, 5);
  return options;
}
export async function use(c: C, response: AuthenticationResponseJSON): Promise<void> {
  const challenge = challengeIn(response.response.clientDataJSON),
    ticket = await redeem(c.env, 'passkey', challenge);
  if (!ticket || ticket.user) throw refused();
  const key = await c.env.DB.prepare('SELECT * FROM passkeys WHERE id = ?')
    .bind(response.id)
    .first<{ id: string; user_id: string; public_key: ArrayBuffer; counter: number; transports: string }>();
  if (!key)
    throw new Oops(404, {
      code: 'not-found',
      error: "We don't have a list for that passkey. It may have been deleted.",
    });
  const { verifyAuthenticationResponse } = await library(),
    { id, origin } = site(c);
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: id,
    requireUserVerification: false,
    credential: {
      id: key.id,
      publicKey: new Uint8Array(key.public_key),
      counter: key.counter,
      transports: JSON.parse(key.transports) as AuthenticatorTransport[],
    },
  }).catch(() => null);
  if (!result?.verified) throw refused();
  await c.env.DB.prepare('UPDATE passkeys SET counter = ? WHERE id = ?')
    .bind(result.authenticationInfo.newCounter, key.id)
    .run();
  await switchTo(c, key.user_id);
}
