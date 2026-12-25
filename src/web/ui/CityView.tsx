import { useEffect, useRef, useState } from 'react';
import type { Answer } from '../../shared/types';
import { useCalm, useDark, useSettings } from '../lib/settings';
import type { CityData } from '../scene/city/City';
import { loadCity, type Rooftops } from '../scene/city/live';
import { SKIES } from '../scene/city/moods';

interface Props {
  data: CityData;
  answer: Answer;
  cat?: boolean;
  grow?: string | number;
  className?: string;
  /** Says whether the cat came along, since the street works without it. Without a city and an answer, it's leaving. */
  onReady?: (city: Rooftops | null, came?: boolean) => void;
  children?: React.ReactNode;
}

/** The rooftops. Borrows the one shared city while it is on screen. */
export function CityView({ data, answer, cat = false, grow = 0, className = '', onReady, children }: Props) {
  const host = useRef<HTMLDivElement>(null),
    [city, setCity] = useState<Rooftops | null>(null),
    calm = useCalm(),
    dark = useDark(),
    { coat } = useSettings(),
    ready = useRef(onReady),
    wake = useRef(() => {}),
    grown = useRef<unknown>(null);
  ready.current = onReady;

  useEffect(() => {
    const spot = host.current!; // the ref is empty again by the time this page is cleaned up
    let gone = false,
      held: Rooftops | null = null,
      clean = () => {};
    // The page itself comes first. The street can wait for a quiet moment
    const wait = setTimeout(() => void begin(), 60);
    const begin = async () => {
      const next = await loadCity().catch(() => null);
      if (gone || !host.current) return;
      if (!next) {
        ready.current?.(null, false);
        return;
      }
      held = next;
      next.onStep = null;
      next.leave();
      next.showFish = true;
      host.current.prepend(next.canvas);
      let seen = false;
      const run = () => {
        if (seen && !document.hidden && !next.still) next.start();
        else next.stop();
      };
      const watch = new IntersectionObserver(
        ([entry]) => {
          seen = !!entry?.isIntersecting;
          run();
        },
        { rootMargin: '80px' },
      );
      let width = host.current.clientWidth;
      const size = new ResizeObserver(() => {
        const now = host.current?.clientWidth ?? 0;
        if (now && now !== width) {
          width = now;
          next.resize();
        }
      });
      wake.current = run;
      watch.observe(host.current);
      size.observe(host.current);
      document.addEventListener('visibilitychange', run);
      clean = () => {
        watch.disconnect();
        size.disconnect();
        document.removeEventListener('visibilitychange', run);
      };
      setCity(next);
    };
    return () => {
      gone = true;
      clean();
      clearTimeout(wait);
      ready.current?.(null);
      // Unless the next page has borrowed it already
      if (held && spot.contains(held.canvas)) {
        held.stop();
        held.canvas.remove();
      }
    };
  }, []);
  useEffect(() => {
    if (!city) return;
    city.still = calm;
    if (calm) {
      city.stop();
      city.draw(0);
    } else wake.current(); // only if it's in view
  }, [city, calm]);
  useEffect(() => {
    city?.paint(SKIES[dark ? 'dark' : 'light'][answer]);
  }, [city, dark, answer]);
  useEffect(() => {
    if (!city) return;
    const animate = grown.current !== grow;
    grown.current = grow;
    city.set(data, animate);
  }, [city, data, grow]);
  useEffect(() => {
    if (!city) return;
    let gone = false;
    void (async () => {
      const came =
        !cat ||
        (await city.addCat(coat).then(
          () => true,
          () => false,
        ));
      if (!gone) ready.current?.(city, came);
    })();
    return () => {
      gone = true;
    };
  }, [city, cat, coat]);
  return (
    <div ref={host} className={`city ${className}`}>
      {children}
    </div>
  );
}
