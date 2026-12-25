import { type CSSProperties, type KeyboardEvent, memo, type ReactNode, useEffect, useRef, useState } from 'react';
import { showDay } from '../../../shared/days';
import { picture } from '../../lib/pictures';
import { useDark } from '../../lib/settings';

/** A day that was cheaper than today, about the same or dearer, or that nobody recorded. */
export type Kind = 'less' | 'same' | 'more' | 'none';

/** How many windows fit in a row. */
const WIDE = 20;
/** The house in the units it was drawn in: tools/pictures/flats.ts has the same numbers. */
const HOUSE = { wide: 11.2, edge: 0.4, cell: 0.52 };
const PARTS = ['roof', 'floors', 'ground', 'windows'];

/** Which of the four pictures of its kind each day gets. The cat only sits in a few. */
const VARIETY: Record<Kind, number[]> = {
  less: [0, 1, 3, 0, 2, 0, 3, 1, 0, 3, 0, 1],
  same: [0, 3, 0, 2, 0, 3, 1, 0, 3, 0, 2, 3],
  more: [0, 1, 2, 3],
  none: [0, 3, 2, 0, 3, 1, 0, 3],
};
/** A number that looks random, but always the same one for a day. */
function mixed(day: number): number {
  const once = Math.imul(day ^ (day >>> 7), 2654435761);
  return Math.imul(once ^ (once >>> 15), 2246822519) >>> 12;
}
const variant = (kind: Kind, day: number): number => VARIETY[kind][mixed(day) % VARIETY[kind].length]!;

/** One window, cut from the sheet that has them all. */
export function Pane({ kind, day = 0, className = '' }: { kind: Kind; day?: number; className?: string }) {
  return (
    <i
      className={`${kind} ${className}`}
      style={{ '--x': `${(variant(kind, day) * 100) / 3}%`, '--wait': `${mixed(day) % 600}ms` } as CSSProperties}
    />
  );
}

/** The windows never change while someone looks at them, so picking one doesn't draw the others again. */
const Floors = memo(function Floors({ kinds, first }: { kinds: Kind[]; first: number }) {
  return Array.from({ length: Math.ceil(kinds.length / WIDE) }, (_, row) => {
    const days = kinds.slice(row * WIDE, (row + 1) * WIDE),
      from = first + row * WIDE,
      begins = days.findIndex((_, i) => showDay(from + i).startsWith('1 '));
    return (
      <div className="floor" key={row}>
        {begins >= 0 && <span className="month">{showDay(from + begins).split(' ')[1]}</span>}
        {days.map((kind, i) => (
          <Pane key={i} kind={kind} day={from + i} className={from + i === first + kinds.length - 1 ? 'last' : ''} />
        ))}
      </div>
    );
  });
});

/** Calls back once, when it's this close to being seen. */
function whenSeen(what: Element, margin: string, then: () => void): () => void {
  const watch = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return;
      watch.disconnect();
      then();
    },
    { rootMargin: margin },
  );
  watch.observe(what);
  return () => watch.disconnect();
}

interface Props {
  kinds: Kind[];
  /** The day of the first window. */
  first: number;
  /** The picked window. */
  at: number | null;
  onPick: (i: number) => void;
  label: string;
  /** What the picked window says. */
  told: string;
  /** What stands below the house and shows the same windows. */
  children: ReactNode;
}
const sheet = (part: string, mode: string): string => picture(`/art/flats-${part}-${mode}.webp`);

/** An old apartment house from the street at the top of the page. The pictures were drawn beforehand, by tools/pictures/flats.ts. */
export function House({ kinds, first, at, onPick, label, told, children }: Props) {
  const mode = useDark() ? 'dark' : 'light',
    house = useRef<HTMLDivElement>(null),
    wall = useRef<HTMLDivElement>(null),
    [near, setNear] = useState(false),
    [drawn, setDrawn] = useState(false),
    [seen, setSeen] = useState(false),
    last = kinds.length - 1,
    rows = Math.ceil(kinds.length / WIDE);

  useEffect(() => whenSeen(house.current!, '700px 0px', () => setNear(true)), []);
  useEffect(() => whenSeen(house.current!, '-22% 0px', () => setSeen(true)), []);
  useEffect(() => {
    if (!near) return;
    let gone = false;
    // The lights wait for the pictures. Without them there would be nothing to see
    void Promise.allSettled(
      PARTS.map((part) => {
        const image = new Image();
        image.src = sheet(part, mode);
        return image.decode();
      }),
    ).then(() => !gone && setDrawn(true));
    return () => {
      gone = true;
    };
  }, [near, mode]);

  const pick = (event: React.PointerEvent) => {
    const box = wall.current!.getBoundingClientRect(),
      column = Math.floor((((event.clientX - box.left) / box.width) * HOUSE.wide - HOUSE.edge) / HOUSE.cell),
      row = Math.floor(((event.clientY - box.top) / box.height) * rows),
      i = row * WIDE + column;
    if (column >= 0 && column < WIDE && row >= 0 && i <= last) onPick(i);
  };
  const walk = (event: KeyboardEvent) => {
    const from = at ?? last,
      to = {
        ArrowLeft: from - 1,
        ArrowRight: from + 1,
        ArrowUp: from - WIDE,
        ArrowDown: from + WIDE,
        Home: 0,
        End: last,
      }[event.key];
    if (to === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (at === null) onPick(last);
    else if (to >= 0 && to <= last) onPick(to);
  };
  const pictures = near
    ? Object.fromEntries(PARTS.map((part) => [`--${part}`, `url(${sheet(part, mode)})`]))
    : undefined;
  return (
    <div style={pictures as CSSProperties}>
      <div
        ref={house}
        className={`flats${seen && drawn ? ' lit' : ''}`}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={kinds.length}
        aria-valuenow={(at ?? last) + 1}
        aria-valuetext={told}
        onPointerMove={pick}
        onPointerDown={pick}
        onKeyDown={walk}
      >
        <div className="roof" />
        <div className="wall" ref={wall}>
          <Floors kinds={kinds} first={first} />
          <b className="today">Today</b>
          {at !== null && (
            <span
              key={at}
              className="picked"
              style={{
                left: `${((HOUSE.edge + ((at % WIDE) + 0.5) * HOUSE.cell) / HOUSE.wide) * 100}%`,
                top: `${((Math.floor(at / WIDE) + 0.5) / rows) * 100}%`,
              }}
            >
              <Pane kind={kinds[at]!} day={first + at} />
            </span>
          )}
        </div>
        <div className="ground" />
      </div>
      {children}
    </div>
  );
}
