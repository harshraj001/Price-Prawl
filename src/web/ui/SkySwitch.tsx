import { flushSync } from 'react-dom';
import { change, isCalm, useDark } from '../lib/settings';
import { play } from '../lib/speaker';

/** Day or night. Where the browser can, the new sky spreads over the page from this button. */
function turn(button: HTMLElement, dark: boolean): void {
  const theme = dark ? 'light' : 'dark',
    root = document.documentElement;
  play(dark ? 'morning' : 'evening');
  if (isCalm() || !('startViewTransition' in document)) return change({ theme });
  const box = button.getBoundingClientRect(),
    x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  root.style.setProperty('--sky-at', `${x}px ${y}px`);
  root.style.setProperty('--sky-far', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  root.classList.add('turning');
  const turning = document.startViewTransition(() => flushSync(() => change({ theme })));
  latest = turning;
  const done = () => {
    if (latest === turning) root.classList.remove('turning'); // a second press may have started another
  };
  turning.finished.then(done, done);
}
let latest: ViewTransition | null = null;

/** A small sky over the rooftops. The sun or the moon slides across, and says which one it is now. */
export function SkySwitch() {
  const dark = useDark();
  return (
    <button
      type="button"
      className={dark ? 'icon sky night' : 'icon sky'}
      aria-label={dark ? 'Switch to light' : 'Switch to dark'}
      onClick={(event) => turn(event.currentTarget, dark)}
    >
      <svg viewBox="0 0 60 32" aria-hidden="true">
        <defs>
          <clipPath id="sky-shape">
            <rect width="60" height="32" rx="16" />
          </clipPath>
          <linearGradient id="sky-day" x2="0" y2="1">
            <stop stopColor="#2f9fe0" />
            <stop offset="1" stopColor="#c5ebf7" />
          </linearGradient>
          <linearGradient id="sky-night" x2="0" y2="1">
            <stop stopColor="#0c1638" />
            <stop offset="1" stopColor="#41448f" />
          </linearGradient>
          <radialGradient id="sky-sun" cx=".36" cy=".3" r=".78">
            <stop stopColor="#fff7c9" />
            <stop offset=".45" stopColor="#ffcf3f" />
            <stop offset="1" stopColor="#f28a0c" />
          </radialGradient>
          <radialGradient id="sky-moon" cx=".36" cy=".3" r=".8">
            <stop stopColor="#ffffff" />
            <stop offset=".55" stopColor="#dfe4f1" />
            <stop offset="1" stopColor="#929dbd" />
          </radialGradient>
          <linearGradient id="sky-rim" x2="0" y2="1">
            <stop stopColor="#00142b" stopOpacity=".5" />
            <stop offset=".4" stopColor="#00142b" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g clipPath="url(#sky-shape)">
          <rect width="60" height="32" fill="url(#sky-day)" />
          <rect className="late" width="60" height="32" fill="url(#sky-night)" />
          <g className="late stars" fill="#fff">
            <path d="M10 6.500q.4 2.600 3 3-2.600.4-3 3-.4-2.600-3-3 2.600-.4 3-3z" />
            <path d="M23 4.500q.3 1.900 2.200 2.200-1.900.3-2.200 2.200-.3-1.900-2.200-2.200 1.900-.3 2.200-2.200z" />
            <circle cx="17.500" cy="13.500" r=".8" />
            <circle cx="27.500" cy="13" r=".7" />
            <circle cx="5.500" cy="15" r=".7" />
          </g>
          <g className="orb-glow">
            <circle cx="16" cy="16" r="23" fill="#fff" opacity=".14" />
            <circle cx="16" cy="16" r="17.500" fill="#fff" opacity=".17" />
          </g>
          <g className="early clouds" fill="#fff">
            <path d="M34 14.500a3 3 0 0 1 .6-5.900 4.600 4.600 0 0 1 8.700-.9 3.500 3.500 0 0 1 3.200 6.800z" />
            <path
              d="M47 19.500a2.300 2.300 0 0 1 .4-4.500 3.600 3.600 0 0 1 6.700-.5 2.600 2.600 0 0 1 2 5z"
              opacity=".85"
            />
          </g>
          {/* The same rooftops twice: painted by day, and with their lamps on at night */}
          <g className="early">
            <path d="M25 32v-7h7v-3h8v5h5v-7h8v4h7v8z" fill="#e4673c" />
            <path d="M32 22h8v2h-8zM45 20h8v2h-8zM25 25h7v1.800h-7zM53 24h7v1.800h-7z" fill="#ffe9c4" />
            <path
              d="M34 26h1.700v2.500H34zm2.700 0h1.700v2.500h-1.700zM47 24h1.700v2.500H47zm2.700 0h1.700v2.500h-1.700z"
              fill="#0a5f56"
            />
          </g>
          <g className="late">
            <path d="M0 32v-8h6v-4h8v5h6v-3h8v5h7v5z" fill="#141a3c" />
            <path
              d="M8 22.500h1.800V25H8zm2.900 0h1.800V25h-1.800zM8 27h1.800v2.500H8zM22 24.500h1.800V27H22zm2.900 0h1.800V27h-1.800zM2 26.500h1.800V29H2zM15.800 27.500h1.800V30h-1.800z"
              fill="#ffc94d"
            />
          </g>
          <rect width="60" height="32" fill="url(#sky-rim)" />
          <g className="orb">
            <circle cx="16.500" cy="17.300" r="12" fill="#00142b" opacity=".32" />
            <circle cx="16" cy="16" r="12" fill="url(#sky-sun)" />
            <g className="late moon">
              <circle cx="16" cy="16" r="12" fill="url(#sky-moon)" />
              <g fill="#a3adc8">
                <circle cx="12.200" cy="18.800" r="3.100" />
                <circle cx="20.300" cy="20.500" r="1.900" />
                <circle cx="18.600" cy="11.800" r="2.300" />
              </g>
              <g fill="#c3cadd">
                <circle cx="12.600" cy="19.300" r="2.500" />
                <circle cx="20.600" cy="20.800" r="1.500" />
                <circle cx="18.900" cy="12.200" r="1.800" />
              </g>
            </g>
            <path
              d="M8.400 12.200a8.600 8.600 0 0 1 6.200-4.900"
              fill="none"
              stroke="#fff"
              strokeWidth="1.600"
              strokeLinecap="round"
              opacity=".75"
            />
          </g>
        </g>
      </svg>
    </button>
  );
}
