import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Problem } from '../../shared/types';
import { findKey, problemOf, productQuery } from '../lib/api';
import { buzz } from '../lib/joy';
import { hasLink, shopIn } from '../lib/links';
import { useSettings } from '../lib/settings';
import type { Mood } from '../scene/cat/moods';
import { catNow } from '../scene/cat/live';
import { CatSpot, lookTowards } from './CatSpot';
import { Paw } from './icons';

// The box is on screen before the scripts are, so whatever was typed into it by then is kept
const early = typeof document === 'undefined' ? null : (document.querySelector?.('#q') as HTMLInputElement | null);
let typed = early?.value ?? '';
const eager = !!early && early === document.activeElement;

/** The box you paste into, with the cat sitting on it. */
export function Ask({ start = '' }: { start?: string }) {
  const { name } = useSettings(),
    navigate = useNavigate(),
    cache = useQueryClient(),
    input = useRef<HTMLInputElement>(null),
    run = useRef(0);
  const [text, setText] = useState(() => typed),
    [mood, setMood] = useState<Mood>('listen'),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(''),
    [problem, setProblem] = useState<Problem | null>(null),
    canPaste = typeof navigator.clipboard?.readText === 'function' && matchMedia('(pointer: coarse)').matches;

  const refuse = useCallback((next: Problem) => {
    setProblem(next);
    setBusy(false);
    setMood('puzzled');
    buzz(30);
    catNow()?.cat.flinch();
  }, []);
  /** With `instead`, the answer takes this page's place, or Back would land here and be sent forward again. */
  const check = useCallback(
    async (raw: string, instead = false) => {
      const words = raw.trim(),
        mine = ++run.current;
      setProblem(null);
      if (!words) {
        refuse({ code: 'not-a-link', error: 'Paste a link first, or type what you want to buy.' });
        input.current?.focus();
        return;
      }
      if (!hasLink(words)) {
        void navigate({ to: '/find', search: { q: words }, replace: instead });
        return;
      }
      const shop = shopIn(words);
      setBusy(true);
      setMood('listen');
      setNote(shop ? `Finding it at ${shop}` : 'Reading that page');
      try {
        const { key } = await findKey(words);
        if (mine !== run.current) return;
        setNote('Going through its old prices');
        await cache.ensureQueryData(productQuery(key));
        if (mine === run.current) await navigate({ to: '/p/$key', params: { key }, replace: instead });
      } catch (error) {
        if (mine === run.current) refuse(problemOf(error));
      }
    },
    [cache, navigate, refuse],
  );
  useEffect(() => {
    if (eager && !start) input.current?.focus({ preventScroll: true });
    typed = '';
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (start) {
      setText(start);
      void check(start, true);
    }
    return () => {
      run.current++;
    };
  }, [start, check]);

  return (
    <>
      <div className="askw">
        <CatSpot mood={mood} />
        <form
          className="ask"
          action="/"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void check(text);
          }}
        >
          <label className="sr" htmlFor="q">
            Product link or name
          </label>
          <input
            id="q"
            name="q"
            ref={input}
            value={text}
            placeholder={canPaste ? 'Link or product name' : 'Paste a link or type a name'}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-describedby="ask-note"
            onChange={(event) => {
              setText(event.target.value);
              setProblem(null);
              run.current++; // whatever we were looking up isn't what they want any more
              setBusy(false);
              setMood('listen');
              lookTowards(event.target, Math.min(0.9, 0.05 + event.target.value.length / 60));
            }}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData('text');
              if (hasLink(pasted) && !text) {
                event.preventDefault();
                setText(pasted);
                void check(pasted);
              }
            }}
          />
          {canPaste && !text && (
            <button
              type="button"
              className="txt paste"
              onClick={() =>
                void navigator.clipboard.readText().then(
                  (pasted) => {
                    setText(pasted.slice(0, 2000));
                    if (pasted.trim()) void check(pasted);
                  },
                  () => input.current?.focus(),
                )
              }
            >
              Paste
            </button>
          )}
          <button type="submit" className={`btn gold${busy ? ' busy' : ''}`} aria-disabled={busy}>
            <span className="word">{busy ? 'Sniffing' : `Ask ${name}`}</span>
            <Paw />
          </button>
        </form>
      </div>
      <div className="msg" id="ask-note" role="status">
        {problem ? (
          <p>
            {problem.error}
            {problem.code === 'unknown-shop' && problem.shop ? ` (${problem.shop})` : ''}{' '}
            {problem.words && problem.words.length > 3 && (
              <Link to="/find" search={{ q: problem.words }}>
                Look for it in other shops
              </Link>
            )}
          </p>
        ) : busy ? (
          <p className="working">{note}</p>
        ) : (
          <p>{name} checks what it really sold for, then tells you straight.</p>
        )}
      </div>
    </>
  );
}
