import { type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rupees, showDay, today } from '../../shared/days';
import type { Answer, Festival, Stretch } from '../../shared/types';
import { acrossOf, inRows, plan, readable, stops } from '../lib/roofs';
import { useSettings, useWidth } from '../lib/settings';
import type { Rooftops } from '../scene/city/live';
import { FISH_UP, VIEW } from '../scene/city/view';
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
  labels: { label: HTMLElement; at: number; half: number; bottom: number }[];
  /** The label over the fish. */
  least: { label: HTMLElement; at: number; half: number; top: number; bottom: number } | null;
}
/** Half the width of the cat, in units. */
const CAT = 1.1;

/** The bubble has no place before the cat has one. */
const HIDDEN = { visibility: 'hidden' } as const;
const measured = (label: HTMLElement | null): Sizes['least'] =>
  label && {
    label,
    at: label.offsetLeft,
    half: label.offsetWidth / 2,
    top: label.offsetTop,
    bottom: label.offsetTop + label.offsetHeight + 40, // with the fish
  };

/** The price history as a street you can walk. Drag the cat, or use the arrow keys. */
export function PriceCity({ history, span, answer, festivals, seed, price }: Props) {
  const { name } = useSettings(),
    width = useWidth(),
    across = acrossOf(width),
    street = useMemo(
      () => plan(history, span, today(), festivals, { seed, kites: 2, across }),
      [history, span, festivals, seed, across],
    );
  const least = street.city.roofs.find((roof) => roof.low), // where the fish hangs
    ends = useMemo(() => stops(across), [across]);
  const city = useRef<Rooftops | null>(null),
    say = useRef<HTMLDivElement>(null),
    slider = useRef<HTMLInputElement>(null),
    box = useRef<HTMLDivElement>(null),
    [touched, setTouched] = useState(false),
    latest = useRef(street),
    walk = useRef(ends),
    shown = useRef(street.to), // the day in the bubble
    end = useRef(street.to),
    sizes = useRef<Sizes | null>(null),
    steered = useRef(false); // by the slider, which then keeps the day that was asked for while the cat walks there
  latest.current = street;
  walk.current = ends;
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
      { day, price: then } = priceAt(walk.current.dayAt(x));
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
            bottom: label.offsetTop + label.offsetHeight,
          })),
        least: same ? same.least : measured(box.current!.querySelector<HTMLElement>('.least')),
      };
    }
    const { half, high, wide, labels, least } = sizes.current!,
      left = Math.max(half + 8, Math.min(wide - half - 8, x * wide)),
      top = Math.max(-16, now.catTop - high - 6);
    bubble.style.visibility = '';
    bubble.style.transform = `translate(${left - half}px, ${top}px)`;
    bubble.style.setProperty('--tip', `${Math.max(14, Math.min(half * 2 - 14, x * wide - left + half))}px`);
    // A festival's name steps aside while the bubble is over it
    for (const { label, at, half: reach, bottom } of labels)
      label.classList.toggle('shy', Math.abs(at - left) < half + reach + 12 && top < bottom + 12);
    // So does the lowest price. While the cat stands on it, the bubble says so already
    if (least) {
      const { label, at, half: reach, top: from, bottom: to } = least,
        cat = (CAT * wide) / acrossOf(wide),
        caught = !!low && day >= low.first && day <= low.day,
        under = Math.abs(at - left) < half + reach + 6 && top < to && top + high + 8 > from,
        // Next to the cat it moves over a little, and its tip still points at the fish
        apart = at - x * wide,
        push = now.catTop < to ? Math.max(0, cat + reach - Math.abs(apart)) : 0,
        edge = apart < 0 ? at - reach - push : wide - at - reach - push;
      label.classList.toggle('shy', caught || under || push > 24 || edge < 3);
      label.style.setProperty('--push', `${Math.min(24, push) * (apart < 0 ? -1 : 1)}px`);
    }
    if (moved && !steered.current) mark(day);
  }, []);
  // It walks in from the right, so it ends up facing the past
  const ready = useCallback(
    (next: Rooftops | null) => {
      city.current = next;
      if (!next) return;
      next.onStep = tell;
      next.enter(1.03);
      next.goTo(walk.current.place(latest.current.placeOf(latest.current.to)));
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
    now.goTo(ends.place(street.placeOf(day)));
    tell(now.catX); // the names moved, even if the cat didn't
  }, [street, ends, tell]);
  const goTo = (x: number) => {
    setTouched(true);
    city.current?.goTo(x);
    if (city.current && !city.current.running) tell(x);
  };
  const drag = (event: PointerEvent) => {
    if (event.type === 'pointermove' && event.pointerType !== 'mouse' && !event.buttons) return;
    steered.current = false;
    const area = box.current!.getBoundingClientRect();
    goTo(Math.max(ends.first, Math.min(ends.last, (event.clientX - area.left) / area.width)));
  };

  return (
    <div className="street" ref={box} onPointerDown={drag} onPointerMove={drag}>
      <CityView data={street.city} answer={answer} cat grow={`${span}-${seed}`} onReady={ready}>
        {inRows(street.festivals, width).map((festival) => (
          <span
            className={festival.row ? 'fest second' : 'fest'}
            key={festival.name + festival.at}
            style={{ left: `${festival.at * 100}%` }}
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
              left: `clamp(48px, ${((least.a + least.b) / 2) * 100}%, calc(100% - 48px))`,
              bottom: `${((least.y + FISH_UP + 0.62 - VIEW.floor) / VIEW.high) * 100}%`,
            }}
          >
            <b className="num">{rupees(street.low.price)}</b> lowest
          </span>
        )}
        <div className="say" ref={say} aria-hidden="true" style={HIDDEN}>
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
            goTo(ends.place(street.placeOf(day)));
          }}
        />
      </CityView>
      <div className="months" aria-hidden="true">
        {readable(street.months, width).map((month) => (
          <span key={month.at} style={{ left: `${month.at * 100}%` }}>
            {month.label}
          </span>
        ))}
      </div>
    </div>
  );
}
