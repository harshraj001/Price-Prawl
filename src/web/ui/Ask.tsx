import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Problem } from '../../shared/types';
import { findKey, problemOf, productQuery } from '../lib/api';
import { buzz } from '../lib/joy';
import { hasLink, keyIn, shopIn } from '../lib/links';
import { useSettings, useWidth } from '../lib/settings';
import { play } from '../lib/speaker';
import type { Mood } from '../scene/cat/moods';
import { catNow } from '../scene/cat/live';
import { CatSpot, lookTowards } from './CatSpot';
import { Paw } from './icons';

// The box is on screen before the scripts are, and someone may be typing in it until the moment ours takes its place
let early = typeof document === 'undefined' ? null : (document.querySelector?.('#q') as HTMLInputElement | null),
  held = !!early && early === document.activeElement;
early?.addEventListener('focus', () => (held = true));
early?.addEventListener('blur', ({ target }) =>
  // Being taken away looks like leaving, but only someone who left leaves the box behind
  setTimeout(() => (held &&= !(target as Element).isConnected)),
);

/** The box you paste into, with the cat sitting on it. */
export function Ask({ start = '' }: { start?: string }) {
  const { name } = useSettings(),
    navigate = useNavigate(),
    cache = useQueryClient(),
    input = useRef<HTMLInputElement>(null),
    run = useRef(0);
  const [text, setText] = useState(''),
    [mood, setMood] = useState<Mood>('listen'),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(''),
    [problem, setProblem] = useState<Problem | null>(null),
    canPaste = typeof navigator.clipboard?.readText === 'function' && matchMedia('(pointer: coarse)').matches,
    narrow = useWidth() < 350;

  const refuse = useCallback((next: Problem) => {
    setProblem(next);
    setBusy(false);
    setMood('puzzled');
    buzz(30);
    play('sorry');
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
        const key = keyIn(words) ?? (await findKey(words)).key;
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
  useLayoutEffect(() => {
    const old = early,
      box = input.current!;
    early = null;
    if (!old || start) return;
    box.value = old.value; // right away, because the caret can't go where there's no text yet
    setText(old.value);
    if (!held) return;
    box.focus({ preventScroll: true });
    box.setSelectionRange(old.selectionStart, old.selectionEnd);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (start) {
      setText(start);
      void check(start, true);
    }
    const runs = run; // a counter, and leaving makes whatever is under way too old
    return () => {
      runs.current++;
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
            placeholder={narrow ? 'Link or name' : canPaste ? 'Link or product name' : 'Paste a link or type a name'}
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
            {problem.words && (
              <Link to="/find" search={{ q: problem.words }}>
                {problem.code === 'not-a-product' ? `Search for ${problem.words}` : 'Look for it in other shops'}
              </Link>
            )}
          </p>
        ) : busy ? (
          <p className="working">{note}</p>
        ) : (
          <p>{name} checks months of old prices at Amazon, Flipkart and more, then tells you straight.</p>
        )}
      </div>
    </>
  );
}
