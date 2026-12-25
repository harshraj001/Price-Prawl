import { type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rupees, showDay, today } from '../../shared/days';
import type { Answer, Festival, Stretch } from '../../shared/types';
import { plan } from '../lib/roofs';
import { useSettings, useWidth } from '../lib/settings';
import type { Rooftops } from '../scene/city/live';
import { VIEW } from '../scene/city/view';
import { CityView } from './CityView';
import { Paw } from './icons';

interface Props {
  history: Stretch[];
  span: number;
  answer: Answer;
  festivals: Festival[];
  seed: number;
  price: number;
}

interface Sizes {
  day: number;
  half: number;
  high: number;
  wide: number;
  labels: { label: HTMLElement; at: number; half: number }[];
}

/* The cat is wider than a day, so it stops a little short of each end. These turn a day into its place, and back. */
const END = 0.05,
  STOP = 0.03;
const place = (x: number) =>
  x < END ? STOP + (x / END) * (END - STOP) : x > 1 - END ? 1 - STOP - ((1 - x) / END) * (END - STOP) : x;
const dayAt = (at: number) =>
  at < END
    ? Math.max(0, ((at - STOP) / (END - STOP)) * END)
    : at > 1 - END
      ? Math.min(0.9999, 1 - ((1 - STOP - at) / (END - STOP)) * END)
      : at;

/** The price history as a street you can walk. Drag the cat, or use the arrow keys. */
export function PriceCity({ history, span, answer, festivals, seed, price }: Props) {
  const { name } = useSettings(),
    street = useMemo(
      () => plan(history, span, today(), festivals, { seed, kites: 2, roomForToday: true }),
      [history, span, festivals, seed],
    );
  const least = street.city.roofs.find((roof) => roof.low); // where the fish hangs
  const width = useWidth(),
    city = useRef<Rooftops | null>(null),
    say = useRef<HTMLDivElement>(null),
    slider = useRef<HTMLInputElement>(null),
    box = useRef<HTMLDivElement>(null),
    [touched, setTouched] = useState(false),
    latest = useRef(street),
    shown = useRef(street.to), // the day in the bubble
    end = useRef(street.to),
    sizes = useRef<Sizes | null>(null),
    steered = useRef(false); // by the slider, which then keeps the day that was asked for while the cat walks there
  latest.current = street;
  useLayoutEffect(() => {
    sizes.current = null;
  }, [street]);

  /** Puts the slider on a day, in words a screen reader can say. */
  const mark = (day: number) => {
    shown.current = day;
    const { price: then } = latest.current.priceAt(latest.current.placeOf(day));
    if (!slider.current) return;
    slider.current.value = String(day);
    slider.current.setAttribute(
      'aria-valuetext',
      `${then === null ? 'No record' : rupees(then)} on ${showDay(day, true)}`,
    );
  };
  /** Keeps the price bubble over the cat without asking React to redraw. */
  const tell = useCallback((x: number) => {
    const bubble = say.current,
      now = city.current,
      { priceAt, low } = latest.current,
      { day, price: then } = priceAt(dayAt(x));
    if (!bubble || !now) return;
    // Measured when the day or the width changes, and not on every step the cat takes
    const same = sizes.current?.wide === now.wide ? sizes.current : null,
      moved = same?.day !== day;
    if (moved) {
      bubble.innerHTML =
        then === null
          ? `<b class="num">No record</b><span>${showDay(day, true)}</span>`
          : `<b class="num">${rupees(then)}</b><span>${low && then === low.price ? '<i>Lowest,</i> ' : ''}${showDay(day, true)}</span>`;
      sizes.current = {
        day,
        half: bubble.offsetWidth / 2,
        high: bubble.offsetHeight,
        wide: now.wide,
        labels:
          same?.labels ??
          [...box.current!.querySelectorAll<HTMLElement>('.fest')].map((label) => ({
            label,
            at: label.offsetLeft,
            half: label.offsetWidth / 2,
          })),
      };
    }
    const { half, high, wide, labels } = sizes.current!,
      left = Math.max(half + 8, Math.min(wide - half - 8, x * wide)),
      top = Math.max(-16, now.catTop - high - 6);
    bubble.style.transform = `translate(${left - half}px, ${top}px)`;
    bubble.style.setProperty('--tip', `${Math.max(14, Math.min(half * 2 - 14, x * wide - left + half))}px`);
    // A festival's name steps aside while the bubble is over it
    for (const { label, at, half: reach } of labels)
      label.classList.toggle('shy', Math.abs(at - left) < half + reach + 8 && top < 48);
    if (moved && !steered.current) mark(day);
  }, []);
  // It walks in from the right, so it ends up facing the past
  const ready = useCallback(
    (next: Rooftops | null) => {
      city.current = next;
      if (!next) return;
      next.onStep = tell;
      next.enter(1.03);
      next.goTo(place(latest.current.placeOf(latest.current.to)));
      requestAnimationFrame(() => tell(next.catX));
    },
    [tell],
  );
  // On another street the same day is somewhere else, so the cat walks there
  useEffect(() => {
    const now = city.current;
    if (!now) return;
    const last = shown.current >= end.current, // still today, even if the tab slept until tomorrow
      day = last ? street.to : Math.max(street.from, Math.min(street.to, shown.current));
    end.current = street.to;
    steered.current = true;
    mark(day);
    now.goTo(place(street.placeOf(day)));
    if (!now.running) tell(now.catX);
  }, [street, tell]);
  const goTo = (x: number) => {
    setTouched(true);
    city.current?.goTo(x);
    if (city.current && !city.current.running) tell(x);
  };
  const drag = (event: PointerEvent) => {
    if (event.type === 'pointermove' && event.pointerType !== 'mouse' && !event.buttons) return;
    steered.current = false;
    const area = box.current!.getBoundingClientRect();
    goTo(Math.max(STOP, Math.min(1 - STOP, (event.clientX - area.left) / area.width)));
  };

  return (
    <div className="street" ref={box} onPointerDown={drag} onPointerMove={drag}>
      <CityView data={street.city} answer={answer} cat grow={`${span}-${seed}`} onReady={ready}>
        {street.festivals.map((festival) => (
          <span
            className="fest"
            key={festival.name + festival.at}
            style={{ left: `clamp(64px, ${festival.at * 100}%, calc(100% - 64px))` }}
          >
            {festival.name}
          </span>
        ))}
        {least && street.low && (
          <span
            className="least"
            aria-hidden="true"
            key={`${span}-${least.a}`}
            style={{
              left: `clamp(58px, ${((least.a + least.b) / 2) * 100}%, calc(100% - 58px))`,
              top: `${(1 - (least.y - VIEW.floor) / VIEW.high) * 100}%`,
            }}
          >
            {rupees(street.low.price)} lowest
          </span>
        )}
        <div className="say" ref={say} aria-hidden="true">
          <b className="num">{rupees(price)}</b>
          <span>Today</span>
        </div>
        {!touched && (
          <div className="grip" aria-hidden="true">
            <b>Drag {name}</b>
            <Paw />
          </div>
        )}
        <input
          ref={slider}
          className="scrub"
          type="range"
          min={street.from}
          max={street.to}
          defaultValue={street.to}
          aria-label="Day in the price history"
          onInput={(event) => {
            const day = Number(event.currentTarget.value);
            steered.current = true;
            mark(day);
            goTo(place(street.placeOf(day)));
          }}
        />
      </CityView>
      <div className="months" aria-hidden="true">
        {street.months
          .filter((_, i) => i % Math.ceil((street.months.length * 62) / width) === 0)
          .map((month) => (
            <span key={month.at} style={{ left: `${month.at * 100}%` }}>
              {month.label}
            </span>
          ))}
      </div>
    </div>
  );
}
