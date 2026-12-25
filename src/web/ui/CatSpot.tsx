import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Answer } from '../../shared/types';
import { burst, buzz, middle } from '../lib/joy';
import { picture } from '../lib/pictures';
import { useDark, useSettings } from '../lib/settings';
import { play, stroking } from '../lib/speaker';
import type { Pose } from '../scene/cat/Cat';
import type { Mood } from '../scene/cat/moods';
import { adjust, catAt, catNow, claim, type Presence, type Spot } from '../scene/cat/live';
import { catLight, SKIES } from '../scene/city/moods';

export const MOOD: Record<Answer, Mood> = { buy: 'happy', wait: 'asleep', else: 'away', unsure: 'puzzled' };
const LOOKS: Partial<Record<Mood, string>> = { happy: 'happy', asleep: 'asleep', away: 'away', puzzled: 'puzzled' };
export const catPicture = (coat: string, look: string): string => picture(`/cats/${coat}-${look}.webp`);

let moved = 0;
addEventListener(
  'pointermove',
  (event) => {
    if (event.pointerType === 'mouse') {
      moved = Date.now();
      catNow()?.lookAt(event.clientX, event.clientY);
    }
  },
  { passive: true },
);
setInterval(() => {
  const cat = catNow();
  if (cat && moved && Date.now() - moved > 3500) {
    cat.cat.target = null;
    moved = 0;
  }
}, 1000);
/** Makes the cat look at something on the page, for a moment. */
export const lookTowards = (el: Element | null, along = 0.5): void => {
  if (!el) return;
  const box = el.getBoundingClientRect();
  moved = Date.now();
  catNow()?.lookAt(box.left + box.width * along, box.top + box.height / 2);
};

/** A place for the cat to sit. Shows a picture first, and the live cat once it's ready. */
export function CatSpot({ mood, answer = 'buy', className = '' }: { mood: Mood; answer?: Answer; className?: string }) {
  const { name, coat } = useSettings(),
    dark = useDark(),
    host = useRef<HTMLButtonElement>(null),
    spot = useRef<Spot | null>(null),
    stroked = useRef(0);
  const [presence, setPresence] = useState<Presence>('picture'),
    pose: Pose = mood === 'asleep' ? 'sleep' : 'sit',
    light = catLight(SKIES[dark ? 'dark' : 'light'][answer]);

  useLayoutEffect(() => {
    const mine: Spot = { el: host.current!, pose, mood, light, show: setPresence };
    spot.current = mine;
    return claim(mine);
    // The spot is claimed once. Later changes go through adjust, below
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (spot.current) adjust(spot.current, { pose, mood, light });
  }, [pose, mood, dark, answer]); // eslint-disable-line react-hooks/exhaustive-deps

  const love = (strength: number) => {
    const el = host.current;
    if (!el) return;
    const [x, y] = middle(el);
    burst([x, y - el.offsetHeight * 0.2], ['heart'], strength, 0.7);
    buzz([8, 60, 8, 60, 8]);
  };
  return (
    <button
      ref={host}
      type="button"
      className={`cat ${pose} ${className}`}
      aria-label={`Stroke ${name}`}
      data-cat={presence}
      data-sky={answer}
      onPointerMove={(event) => {
        const cat = catAt(spot.current);
        if (!cat?.stroke(event.clientX, event.clientY)) return;
        const far = Math.hypot(event.movementX, event.movementY);
        stroking(far);
        stroked.current += far;
        if (stroked.current > 420) {
          stroked.current = 0;
          love(5);
        }
      }}
      onClick={() => {
        const cat = catAt(spot.current)?.cat;
        if (cat) {
          cat.purring = 1;
          if (cat.pose === 'sit') cat.hop();
        }
        play('trill');
        stroking(0);
        love(7);
      }}
    >
      <img src={catPicture(coat, LOOKS[mood] ?? 'idle')} alt="" decoding="sync" fetchPriority="high" />
      <svg className="tint" width="0" height="0" aria-hidden="true">
        <filter id="moonlight" colorInterpolationFilters="sRGB">
          <feColorMatrix values=".81 0 0 0 0  0 .94 0 0 0  0 0 1.16 0 0  0 0 0 1 0" />
        </filter>
      </svg>
    </button>
  );
}
