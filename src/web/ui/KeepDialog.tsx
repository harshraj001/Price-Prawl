import { startRegistration } from '@simplewebauthn/browser';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import qrcode from 'qrcode-generator';
import { useState } from 'react';
import { call, meQuery, problemOf } from '../lib/api';
import { signInWithPasskey, usesPasskeys } from '../lib/passkey';
import { followList } from '../lib/push';
import { Dialog } from './Dialog';
import { KeyIcon, PhoneIcon } from './icons';
import { toast } from './toast';

const picture = (text: string): string => {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) if (code.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`;
  return `<svg viewBox="-3 -3 ${size + 6} ${size + 6}" shape-rendering="crispEdges" role="img" aria-label="Code to scan with your other device"><path fill="#fff" d="M-3-3h${size + 6}v${size + 6}h-${size + 6}z"/><path fill="#0d2320" d="${path}"/></svg>`;
};

/** Ways to keep a list: a passkey for good, or a code to open it on another device. */
export function KeepDialog({ onClose }: { onClose: () => void }) {
  const cache = useQueryClient(),
    { data: me } = useQuery(meQuery),
    [code, setCode] = useState<string | null>(null),
    [typed, setTyped] = useState(''),
    [wrong, setWrong] = useState(''),
    [busy, setBusy] = useState('');
  const run = async (what: string, job: () => Promise<string | null>) => {
    setBusy(what);
    try {
      const words = await job();
      if (words) toast(words);
      await cache.invalidateQueries({ predicate: (query) => ['me', 'list'].includes(String(query.queryKey[0])) });
    } catch (error) {
      const kind = (error as Error).name;
      if (kind === 'InvalidStateError') toast('This device already has a passkey for your list.');
      else if (what === 'join') setWrong(problemOf(error).error);
      else if (kind !== 'NotAllowedError' && kind !== 'AbortError') toast(problemOf(error).error);
    }
    setBusy('');
  };
  const addKey = () =>
    run('key', async () => {
      const optionsJSON = await call<Parameters<typeof startRegistration>[0]['optionsJSON']>('/passkeys/new', {
        body: {},
      });
      await call('/passkeys', { body: await startRegistration({ optionsJSON }) });
      return 'Saved. Use this passkey to open your list anywhere.';
    });
  const join = () =>
    run('join', async () => {
      await call('/move/use', { body: { code: typed } });
      await followList();
      onClose();
      return 'This device now has your list';
    });

  return (
    <Dialog title="Keep your list" onClose={onClose}>
      <p className="say-it">
        Your list belongs to this browser. No email, no password. Save it so you don't lose it, or open it on another
        device.
      </p>
      {usesPasskeys() && (
        <section className="way">
          <KeyIcon />
          <div>
            <h3>Save with a passkey</h3>
            <p>
              {me?.passkeys
                ? `You have ${me.passkeys === 1 ? 'one passkey' : `${me.passkeys} passkeys`}. Sign in with it on any device.`
                : 'Uses your fingerprint, face or screen lock.'}
            </p>
            <div className="row">
              <button type="button" className="btn solid small" disabled={!!busy} onClick={() => void addKey()}>
                {busy === 'key' ? 'Waiting for you' : me?.passkeys ? 'Add another' : 'Create a passkey'}
              </button>
              <button
                type="button"
                className="txt"
                disabled={!!busy}
                onClick={() =>
                  void run('in', async () => {
                    await signInWithPasskey();
                    await followList();
                    onClose();
                    return 'Welcome back. Your list is here.';
                  })
                }
              >
                I already have one
              </button>
            </div>
          </div>
        </section>
      )}
      <section className="way">
        <PhoneIcon />
        <div>
          <h3>Open it on another device</h3>
          {code ? (
            <div className="qr">
              <div dangerouslySetInnerHTML={{ __html: picture(`${location.origin}/join#${code}`) }} />
              <p>
                Scan this, or type{' '}
                <b className="num">
                  {code.slice(0, 4)} {code.slice(4)}
                </b>{' '}
                on the other device. It works once, for 10 minutes.
              </p>
            </div>
          ) : (
            <button
              type="button"
              className="btn ghost small"
              disabled={!!busy}
              onClick={() =>
                void run('code', async () => {
                  setCode((await call<{ code: string }>('/move', { body: {} })).code);
                  return null;
                })
              }
            >
              Show a code
            </button>
          )}
        </div>
      </section>
      <form
        className="join"
        onSubmit={(event) => {
          event.preventDefault();
          void join();
        }}
      >
        <label className="field-label" htmlFor="join-code">
          Got a code from another device?
        </label>
        <div className="row">
          <input
            id="join-code"
            className="in2 num"
            value={typed}
            maxLength={9}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="ABCD 2345"
            aria-describedby="join-wrong"
            aria-invalid={!!wrong}
            onChange={(event) => {
              setTyped(event.target.value.toUpperCase());
              setWrong('');
            }}
          />
          <button type="submit" className="btn ghost small" disabled={!!busy || typed.replace(/\s/g, '').length < 8}>
            Open
          </button>
        </div>
        <p className="wrong" id="join-wrong" role="alert">
          {wrong}
        </p>
      </form>
    </Dialog>
  );
}
