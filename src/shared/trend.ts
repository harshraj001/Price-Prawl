import { calendar } from './days';
import type { Stretch } from './types';

const STEPS = 36,
  EACH = 5;
/** Half a year of prices in 36 letters: 0 is its lowest, z its highest, and a dot means nobody looked. Enough for a small line on a card. */
export function sketch(history: Stretch[], now: number): string {
  const days = calendar(history, now, STEPS * EACH),
    known = days.filter((day): day is number => day !== null),
    low = Math.min(...known),
    room = Math.max(...known) - low;
  return Array.from({ length: STEPS }, (_, i) => {
    const some = days.slice(i * EACH, (i + 1) * EACH).filter((day): day is number => day !== null);
    if (!some.length) return '.';
    // The middle one of the five, so one cheap day doesn't look like a cheap week. The line ends at today's price
    const price = i === STEPS - 1 ? some.at(-1)! : [...some].sort((a, b) => a - b)[some.length >> 1]!;
    return (room ? Math.round(((price - low) / room) * 35) : 0).toString(36);
  }).join('');
}
/** Back to heights from 0 to 1. */
export const heights = (trend: string): (number | null)[] =>
  [...trend].map((letter) => (letter === '.' ? null : parseInt(letter, 36) / 35));
