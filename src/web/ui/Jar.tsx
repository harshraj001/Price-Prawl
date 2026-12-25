import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { picture } from '../lib/pictures';
import { useCalm } from '../lib/settings';
import { play } from '../lib/speaker';

/** How many coins lie in each picture of the jar, from empty to full. `npm run pictures -- jar` draws them. */
export const LEVELS = [0, 1, 3, 6, 10, 15, 21, 28, 36, 46, 54];
/** Where the highest coins of each picture lie, in percent of its width and height. The tool prints these. */
// prettier-ignore
const SPOTS: [number, number][][] = [
  [], [[44, 77]], [[31, 82], [67, 81], [44, 77]], [[69, 74], [45, 74], [61, 83]], [[56, 79], [60, 69], [33, 77]],
  [[32, 72], [65, 74], [56, 65]], [[72, 61], [56, 69], [48, 72]], [[55, 56], [30, 54], [53, 66]],
  [[42, 52], [59, 58], [32, 50]], [[45, 34], [38, 40], [71, 40]], [[52, 30], [63, 33], [43, 38]],
];
/** Each coin is worth ₹250, up to a full jar. The first rupee already shows one. */
const levelOf = (saved: number): number => LEVELS.findLastIndex((coins) => coins <= Math.ceil(saved / 250));
const jarWith = (level: number): string => picture(`/art/jar-${level}.webp`);

/** A glass jar that fills with coins. A few more drop in when it comes into view, and whenever something is added. */
export function Jar({ saved }: { saved: number }) {
  const level = levelOf(Math.max(0, saved)),
    calm = useCalm(),
    [shown, setShown] = useState(level),
    [loaded, setLoaded] = useState(false),
    [inView, setInView] = useState(false),
    [rain, setRain] = useState(0),
    had = useRef(0),
    jar = useRef<HTMLDivElement>(null);
  // The old picture stays until the next one is here, so the jar is never gone
  useEffect(() => {
    if (level === shown) return;
    let wanted = true;
    const next = new Image();
    next.src = jarWith(level);
    void next
      .decode()
      .catch(() => {})
      .then(() => wanted && setShown(level));
    return () => {
      wanted = false;
    };
  }, [level, shown]);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setInView(entry!.isIntersecting), { threshold: 0.6 });
    watcher.observe(jar.current!);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!inView || !loaded || level !== shown) return;
    if (saved > had.current && !calm) setRain((times) => times + 1);
    had.current = saved;
  }, [inView, loaded, level, shown, saved, calm]);
  useEffect(() => {
    if (!rain) return;
    const landing = setTimeout(() => play('coins', { loud: 0.5 }), 560);
    return () => clearTimeout(landing);
  }, [rain]);

  return (
    <div
      className="jar"
      ref={jar}
      role="img"
      aria-label={saved ? `A jar holding ₹${Math.round(saved).toLocaleString('en-IN')}` : 'An empty jar'}
    >
      {/* Behind the picture: they are seen through its glass, and vanish between the coins that lie there */}
      {!calm &&
        rain > 0 &&
        SPOTS[shown]?.map(([x, y], i) => (
          <img
            className="coin"
            key={`${rain} ${i}`}
            src={picture('/art/jar-coin.webp')}
            alt=""
            style={{ left: `${x}%`, top: `${y}%`, '--i': i, '--from': `${-y * 2.6}%` } as CSSProperties}
          />
        ))}
      <img src={jarWith(shown)} width="576" height="672" alt="" onLoad={() => setLoaded(true)} />
    </div>
  );
}
