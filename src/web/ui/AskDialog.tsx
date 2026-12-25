import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from '@tanstack/react-router';
import { useId, useMemo, useRef, useState } from 'react';
import { calendar, readPrice, rupees, today } from '../../shared/days';
import { shortName } from '../../shared/names';
import type { Product } from '../../shared/types';
import { daysAtOrUnder, daysInWords, ENOUGH_DAYS, hasGaps, span, targets } from '../../shared/verdict';
import { call, listQuery, useChange } from '../lib/api';
import { burst, buzz, middle } from '../lib/joy';
import { pushState, type PushState } from '../lib/push';
import { useSettings } from '../lib/settings';
import { play } from '../lib/speaker';
import { Dialog } from './Dialog';
import { PushButton } from './PushButton';

const BARS = 24;
const fits = (price: number | null, max: number): price is number => price !== null && price >= 1 && price <= max;
/** Asks for a price, showing how often it really got there. */
export function AskDialog({
  product,
  named = false,
  onClose,
}: {
  product: Pick<Product, 'key' | 'name' | 'price' | 'history'>;
  /** Says which product it's about, where the page has more than one. */
  named?: boolean;
  onClose: () => void;
}) {
  const { name } = useSettings(),
    { data: list } = useQuery(listQuery),
    had = list?.watches.find((watch) => watch.key === product.key),
    field = useRef<HTMLInputElement>(null),
    help = useId();
  const { picks, min, max, days, gaps, bars } = useMemo(() => {
    const picks = targets(product),
      all = calendar(product.history, today()),
      known = all.filter((day): day is number => day !== null),
      max = Math.max(1, product.price - 1),
      min = Math.max(1, Math.min(max, Math.round(Math.min(product.price * 0.9, ...known) * 0.93))),
      bars = Array.from({ length: BARS }, () => 0);
    for (const day of known)
      if (day >= min && day <= max)
        bars[Math.min(BARS - 1, Math.floor(((day - min) / Math.max(1, max - min)) * BARS))]!++;
    return { picks, min, max, days: known.length, gaps: hasGaps(all), bars };
  }, [product]);
  const [target, setTarget] = useState<number | null>(null),
    price = Math.min(max, target ?? had?.target ?? picks[Math.min(1, picks.length - 1)]?.price ?? max),
    [done, setDone] = useState(false),
    // What is in the field while someone types. It turns back into a tidy price when they leave it
    [typed, setTyped] = useState<string | null>(null),
    wrong = typed !== null && !fits(readPrice(typed), max),
    text = typed ?? price.toLocaleString('en-IN');
  const choose = (value: number) => {
    setTyped(null);
    setTarget(value);
  };
  const watch = useChange((value: number) => call(`/list/${product.key}`, { method: 'PUT', body: { target: value } }));
  const hits = daysAtOrUnder(product, price),
    tallest = Math.max(1, ...bars);
  const [told, setTold] = useState<PushState | null>(null),
    here = useLocation().pathname === '/list';
  const save = () =>
    watch.mutate(price, {
      onSuccess: () => {
        void pushState().then(setTold);
        setDone(true);
        buzz([12, 40, 12]);
        play('saved');
        setTimeout(() => {
          const cat = document.querySelector('dialog .cat');
          if (cat) burst(middle(cat), ['fish', 'heart'], 14);
        }, 80);
      },
    });

  if (done)
    return (
      <Dialog title={`${name} is on it`} mood="happy" onClose={onClose}>
        <p className="say-it">
          Watching for <b>{rupees(price)}</b>. When it gets there,{' '}
          {told === 'blocked' || told === 'none' ? "it's marked in your list." : 'you hear once.'}
        </p>
        <div className="stack">
          <PushButton />
          {!here && (
            <Link to="/list" className="btn ghost" onClick={onClose}>
              See my list
            </Link>
          )}
        </div>
      </Dialog>
    );
  return (
    <Dialog title="Tell me when it drops to" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (wrong) {
            play('sorry');
            field.current?.focus();
          } else save();
        }}
      >
        {named && <p className="which">{shortName(product.name)}</p>}
        <label className="tgt num">
          <span aria-hidden="true">₹</span>
          <input
            ref={field}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={14}
            style={{ width: `${Math.max(2, text.length)}ch` }}
            value={text}
            aria-label="Target price in rupees"
            aria-invalid={wrong}
            aria-describedby={help}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              const value = readPrice(event.target.value);
              setTyped(event.target.value);
              if (value !== null) setTarget(Math.max(1, Math.min(max, value))); // too much is as far right as it goes
            }}
            onBlur={() => {
              if (!wrong) setTyped(null);
            }}
          />
        </label>
        <p className={`odds${wrong ? ' wrong' : ''}`} id={help} aria-live="polite">
          {wrong
            ? `Type a price from ₹1 to ${rupees(max)}. It costs ${rupees(product.price)} now.`
            : hits
              ? `It was at or below this on ${hits} of ${daysInWords(days, gaps)}.`
              : days < ENOUGH_DAYS
                ? "There isn't enough history yet to say how likely this is."
                : `It hasn't been this low in ${span(days)}.`}
        </p>
        <div className="hist" aria-hidden="true">
          {bars.map((count, i) => (
            <i
              key={i}
              className={min + (i / BARS) * (max - min) <= price ? 'on' : ''}
              style={{ height: `${count ? 14 + (count / tallest) * 86 : 4}%` }}
            />
          ))}
        </div>
        <input
          className="sl"
          type="range"
          min={min}
          max={max}
          value={price}
          aria-label="Target price"
          aria-valuetext={rupees(price)}
          onChange={(event) => {
            choose(Number(event.target.value));
            play('tick');
          }}
        />
        <div className="picks">
          {picks.map((pick) => (
            <button
              key={pick.label}
              type="button"
              aria-pressed={!wrong && pick.price === price}
              onClick={() => {
                choose(pick.price);
                buzz(8);
              }}
            >
              {pick.label}
              <b className="num">{rupees(pick.price)}</b>
            </button>
          ))}
        </div>
        <div className="pair">
          <button type="submit" className="btn solid" disabled={watch.isPending} aria-disabled={wrong}>
            {watch.isPending ? 'Saving' : had ? 'Change my price' : 'Tell me'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
