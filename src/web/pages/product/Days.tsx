import { useMemo, useState } from 'react';
import { calendar, rupees, showDay, today } from '../../../shared/days';
import type { Product, Verdict } from '../../../shared/types';
import { compare, ENOUGH_DAYS } from '../../../shared/verdict';
import { play } from '../../lib/speaker';
import { House, type Kind, Pane } from './House';

const KEYS: [Kind, string][] = [
  ['less', 'Cheaper than today'],
  ['same', 'About the same'],
  ['more', 'Dearer'],
  ['none', 'No record'],
];

/** Half a year as a block of flats: one window a day, lit when it was cheaper than today. */
export function Days({ item, verdict }: { item: Product; verdict: Verdict }) {
  const now = today(),
    days = useMemo(() => calendar(item.history, now), [item, now]),
    first = now - days.length + 1,
    kinds = useMemo(
      () => days.map((price): Kind => (price === null ? 'none' : compare(price, item.price))),
      [days, item.price],
    ),
    [at, setAt] = useState<number | null>(null),
    tell = (i: number): string => {
      const price = days[i]!,
        day = showDay(first + i, true);
      if (price === null) return `${day}: no record`;
      const gap = item.price - price,
        than =
          gap > 0 ? `${rupees(gap)} less than today` : gap < 0 ? `${rupees(-gap)} more than today` : 'same as today';
      return `${day}: ${rupees(price)}, ${than}`;
    };
  return (
    <div>
      <h2>
        {verdict.days < ENOUGH_DAYS
          ? 'Not enough days yet'
          : verdict.cheaper
            ? `${verdict.cheaper} ${verdict.cheaper === 1 ? 'day was' : 'days were'} cheaper`
            : verdict.low !== null && verdict.low < item.price
              ? 'No day was much cheaper'
              : 'No day was cheaper'}
      </h2>
      <p className="lead">Each window is one day of the last six months. Pick one to see its price.</p>
      <House
        kinds={kinds}
        first={first}
        at={at}
        onPick={(day) => {
          if (day !== at) play('tick');
          setAt(day);
        }}
        label={`${verdict.cheaper} of ${verdict.days} days were clearly cheaper than today`}
        told={tell(at ?? days.length - 1)}
      >
        <p className="told">{at === null ? 'Oldest at the top left, today at the bottom right.' : tell(at)}</p>
        <div className="keys">
          {KEYS.map(
            ([kind, words]) =>
              (kind !== 'none' || days.includes(null)) && (
                <span key={kind}>
                  <Pane kind={kind} />
                  {words}
                </span>
              ),
          )}
        </div>
      </House>
    </div>
  );
}
