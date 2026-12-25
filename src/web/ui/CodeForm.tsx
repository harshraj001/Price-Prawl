import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Me } from '../../shared/types';
import { call, client, meQuery, problemOf } from '../lib/api';
import { followList } from '../lib/push';
import { toast } from './toast';

/** The eight letters of a code, out of whatever was typed or pasted. A whole link has them after the #. */
export const codeIn = (text: string): string =>
  text
    .replace(/^.*#/s, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);

/** What becomes of the list that is here now. */
export const oldList = (me: Me | undefined): string =>
  me?.passkeys ? 'The list that is here now stays safe with its passkey.' : 'Anything already saved here comes along.';

export async function openList(code: string): Promise<void> {
  await call('/move/use', { body: { code } });
  await followList();
  await Promise.all([client.invalidateQueries({ queryKey: ['me'] }), client.invalidateQueries({ queryKey: ['list'] })]);
  toast('This device now has your list');
}

/** A field for the code that another device shows. */
export function CodeForm({ label, onDone }: { label: string; onDone: () => void }) {
  const { data: me } = useQuery(meQuery),
    [typed, setTyped] = useState(''),
    [wrong, setWrong] = useState(''),
    [busy, setBusy] = useState(false),
    code = codeIn(typed);
  const open = async () => {
    setBusy(true);
    try {
      await openList(code);
      onDone();
    } catch (error) {
      setWrong(problemOf(error).error);
    }
    setBusy(false);
  };
  return (
    <form
      className="join"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.length === 8) void open();
        else setWrong('A code has 8 letters and numbers.');
      }}
    >
      <label className="field-label" htmlFor="join-code">
        {label}
      </label>
      <div className="row">
        <input
          id="join-code"
          className="in2 num"
          value={typed}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABCD 2345"
          aria-describedby="join-wrong join-old"
          aria-invalid={!!wrong}
          onChange={(event) => {
            // No limit on the length, because browsers cut a pasted code before we can take out what doesn't belong
            setTyped(event.target.value.toUpperCase().trimStart());
            setWrong('');
          }}
        />
        <button type="submit" className="btn ghost small" disabled={busy || !code}>
          Open
        </button>
      </div>
      <p className="wrong" id="join-wrong" role="alert">
        {wrong}
      </p>
      {me?.signedIn && (
        <p className="old" id="join-old">
          This device switches to the other list. {oldList(me)}
        </p>
      )}
    </form>
  );
}
