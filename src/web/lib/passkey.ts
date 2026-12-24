import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser';
import { call } from './api';
export const usesPasskeys = (): boolean => browserSupportsWebAuthn();
export async function signInWithPasskey(): Promise<void> {
  const optionsJSON = await call<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/sign-in/options', {
    body: {},
  });
  await call('/sign-in', { body: await startAuthentication({ optionsJSON }) });
}
