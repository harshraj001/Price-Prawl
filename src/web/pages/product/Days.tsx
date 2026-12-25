import { useMemo, useState } from 'react';
import { calendar, rupees, showDay, today } from '../../../shared/days';
import type { Product, Verdict } from '../../../shared/types';
import { compare, ENOUGH_DAYS } from '../../../shared/verdict';

/** How many windows fit in a row. */
const WIDE = 20;

/** Half a year as a block of flats: one window a day, lit when it was cheaper than today. */
export function Days({ item, verdict }: { item: Product; verdict: Verdict }) {
  const now = today(),
    days = useMemo(() => calendar(item.history, now), [item, now]),
    [at, setAt] = useState<number | null>(null),
    kind = (price: number | null) => (price === null ? 'none' : compare(price, item.price));
  const pick = (event: React.PointerEvent) => {
    const i = (document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null)?.dataset?.['i'];
    if (i !== undefined) setAt(Number(i));
  };
  const day = at === null ? null : now - days.length + 1 + at,
    price = at === null ? null : days[at]!,
    gap = price === null ? 0 : item.price - price;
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
      <div
        className="flats"
        role="img"
        aria-label={`${verdict.cheaper} of ${verdict.days} days were clearly cheaper than today`}
        onPointerMove={pick}
        onPointerDown={pick}
      >
        <div className="top-floor" aria-hidden="true">
          <i className="tank" />
          <i className="tank two" />
          <i className="mast" />
          <i className="door" />
        </div>
        <div className="wall" style={{ gridTemplateColumns: `repeat(${WIDE},1fr)` }}>
          {days.map((value, i) => (
            <i key={i} data-i={i} className={`${kind(value)}${i === at ? ' on' : ''}`} />
          ))}
        </div>
        <div className="ground" aria-hidden="true">
          <i />
          <i />
          <i className="gate" />
          <i />
          <i />
        </div>
      </div>
      <p className="told" role="status">
        {day === null
          ? `Oldest at the top left, today at the bottom right.`
          : price === null
            ? `${showDay(day, true)}: no record`
            : `${showDay(day, true)}: ${rupees(price)}${gap > 0 ? `, ${rupees(gap)} less than today` : gap < 0 ? `, ${rupees(-gap)} more than today` : ', same as today'}`}
      </p>
      <div className="keys">
        <span>
          <i className="less" />
          Cheaper than today
        </span>
        <span>
          <i className="same" />
          About the same
        </span>
        <span>
          <i className="more" />
          Dearer
        </span>
        {days.includes(null) && (
          <span>
            <i className="none" />
            No record
          </span>
        )}
      </div>
    </div>
  );
}
