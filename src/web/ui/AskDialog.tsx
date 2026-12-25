import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { calendar, rupees, today } from '../../shared/days';
import { shortName } from '../../shared/names';
import type { Product } from '../../shared/types';
import { daysAtOrUnder, daysInWords, ENOUGH_DAYS, hasGaps, targets } from '../../shared/verdict';
import { call, listQuery, useChange } from '../lib/api';
import { burst, buzz, chime, middle } from '../lib/joy';
import { useSettings } from '../lib/settings';
import { Dialog } from './Dialog';
import { PushButton } from './PushButton';

const BARS = 24;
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
    slider = useRef<HTMLInputElement>(null);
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
    [done, setDone] = useState(false);
  const watch = useChange((value: number) => call(`/list/${product.key}`, { method: 'PUT', body: { target: value } }));
  const hits = daysAtOrUnder(product, price),
    tallest = Math.max(1, ...bars);
  const save = () =>
    watch.mutate(price, {
      onSuccess: () => {
        setDone(true);
        buzz([12, 40, 12]);
        chime('win');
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
          Watching for <b>{rupees(price)}</b>. You'll hear once, when it gets there.
        </p>
        <div className="stack">
          <PushButton />
          <Link to="/list" className="btn ghost" onClick={onClose}>
            See my list
          </Link>
        </div>
      </Dialog>
    );
  return (
    <Dialog title="Tell me when it drops to" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {named && <p className="which">{shortName(product.name)}</p>}
        <div className="tgt num">{rupees(price)}</div>
        <p className="odds" aria-live="polite">
          {hits
            ? `It was at or below this on ${hits} of ${daysInWords(days, gaps)}.`
            : days < ENOUGH_DAYS
              ? "There isn't enough history yet to say how likely this is."
              : "It hasn't been this low in the last six months."}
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
          ref={slider}
          className="sl"
          type="range"
          min={min}
          max={max}
          value={price}
          aria-label="Target price"
          aria-valuetext={rupees(price)}
          onChange={(event) => setTarget(Number(event.target.value))}
        />
        <div className="picks">
          {picks.map((pick) => (
            <button
              key={pick.label}
              type="button"
              aria-pressed={pick.price === price}
              onClick={() => {
                setTarget(pick.price);
                buzz(8);
                chime('tap');
              }}
            >
              {pick.label}
              <b className="num">{rupees(pick.price)}</b>
            </button>
          ))}
        </div>
        <div className="pair">
          <button type="submit" className="btn solid" disabled={watch.isPending}>
            {watch.isPending ? 'Saving' : had ? 'Change my price' : 'Tell me'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
