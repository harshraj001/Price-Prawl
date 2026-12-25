import { DAY, priceOn, today } from '../../shared/days';
import type { DailyRound, Stretch } from '../../shared/types';
import type { CityData } from '../scene/city/City';
import { RUN } from '../scene/city/view';
import { plan, seedOf } from './roofs';

/** From this score on, a round counts as caught. */
export const CAUGHT = 60;

export interface Street {
  city: CityData;
  /** The day at a place from 0 to 1, and what it costs then. */
  at: (x: number) => { day: number; price: number };
}
/**
 * The street of one round. The run goes from its first day to its last. The first and last prices carry on
 * to the edges of the picture, so that the cat has a roof to wait on and one to land on. `across` is the width of the
 * street in units. It changes where the houses end, but not where the days are: the run is the same on every screen.
 */
export function streetOf(round: DailyRound, across = 31): Street {
  const { history } = round,
    end = history.at(-1)![1],
    start = Math.max(history[0]![0], end - 179),
    // Shops go on selling on days when nobody wrote the price down, so the last known one stands
    priceAt = (day: number) => priceOn(history, day, 999) ?? round.high,
    perDay = (end - start + 1) / (RUN.to - RUN.from),
    before = Math.ceil(perDay * RUN.from),
    after = Math.ceil(perDay * (1 - RUN.to)),
    longer: Stretch[] = [
      [start - before, start - 1, priceAt(start)],
      ...history
        .filter(([, to]) => to >= start)
        .map(([from, to, price]): Stretch => [Math.max(from, start), to, price]),
      [end + 1, end + after, priceAt(end)],
    ],
    drawn = plan(longer, before + after + end - start + 1, end + after, [], {
      seed: seedOf(round.name),
      kites: 2,
      across,
      even: true,
    });
  return {
    city: { ...drawn.city, mist: true },
    at: (x) => {
      const day = Math.max(start, Math.min(end, drawn.priceAt(x).day));
      return { day, price: priceAt(day) };
    },
  };
}
/** How much of the possible saving someone got, from 0 to 100. */
export const scoreOf = ({ low, high }: DailyRound, paid: number): number =>
  Math.max(0, Math.min(100, Math.round(((high - paid) / Math.max(1, high - low)) * 100)));

/** Days in a row on which someone finished the game. */
export interface Streak {
  last: number;
  count: number;
}
export const addDay = (before: Streak | null, day: number): Streak => {
  if (before?.last === day) return before;
  return { last: day, count: before?.last === day - 1 ? before.count + 1 : 1 };
};

/** How long until midnight in India, in words. */
export function untilTomorrow(now: number): string {
  const midnight = (today(now) + 1) * DAY - 5.5 * 3_600_000,
    minutes = Math.ceil((midnight - now) / 60_000),
    hours = Math.floor(minutes / 60);
  return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
}

/** A first game that isn't over yet. */
export interface Going {
  day: number;
  scores: number[];
}
const GOING = 'prawl-game-now',
  STREAK = 'prawl-game-days';
/** What a browser wouldn't save. Going to another page and back must not start the game again there either. */
const unsaved = new Map<string, unknown>();
export function read<T>(key: string): T | null {
  if (unsaved.has(key)) return unsaved.get(key) as T | null;
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
export function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value); // blocked or full
  }
}
export const keepGoing = (game: Going | null): void => write(GOING, game);
/** The scores so far of the first game on this day. */
export function scoresSoFar(day: number, rounds: number): number[] {
  const saved = read<Going>(GOING);
  if (saved?.day !== day || !Array.isArray(saved.scores) || saved.scores.length >= rounds) return [];
  return saved.scores.every(Number.isFinite) ? saved.scores : [];
}
export const countDay = (day: number): void => write(STREAK, addDay(read<Streak>(STREAK), day));
/** How many days in a row, when the last of them is this one. */
export const daysInARow = (day: number): number => {
  const streak = read<Streak>(STREAK);
  return streak?.last === day ? streak.count : 1;
};
