import type { Stretch } from './types';
export const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;
/** Today in India, where the shops are. */
export const today = (now = Date.now()): number => Math.floor((now + IST) / DAY);
export const parseDay = (s: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  const t = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!);
  return Number.isNaN(t) ? null : t / DAY;
};
export const showDay = (d: number, year = false): string =>
  new Date(d * DAY).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(year && { year: 'numeric' }),
    timeZone: 'UTC',
  });
export const rupees = (n: number): string => '₹' + Math.round(n).toLocaleString('en-IN');
/** A price as people type it: "1,299", "₹ 1299" or "Rs. 1,299.00". Null when it isn't one. */
export function readPrice(typed: string): number | null {
  const found = /^(?:₹|rs\.?|inr)?(\d+(?:\.\d*)?)$/i.exec(typed.replace(/[,\s]/g, ''));
  return found ? Math.round(Number(found[1])) : null;
}

/** Puts stretches in order, drops nonsense, and joins neighbours at the same price. */
export function tidy(raw: Stretch[]): Stretch[] {
  const out: Stretch[] = [];
  for (const [a, b, p] of [...raw]
    .filter((s) => s[2] > 0 && Number.isFinite(s[0]) && Number.isFinite(s[1]))
    .map(([a, b, p]) => [Math.min(a, b), Math.max(a, b), Math.round(p)] as Stretch)
    .sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
    const l = out.at(-1);
    if (l && a <= l[1]) {
      // two prices on one day: the later one starts the new stretch
      if (p === l[2]) {
        l[1] = Math.max(l[1], b);
        continue;
      }
      if (a <= l[0]) {
        if (b > l[1]) out.push([l[1] + 1, b, p]);
        else if (l[0] === l[1]) l[2] = p;
        continue;
      }
      l[1] = a - 1;
      out.push([a, b, p]);
      continue;
    }
    if (l && l[2] === p && a - l[1] <= 2) {
      l[1] = b;
      continue;
    }
    out.push([a, b, p]);
  }
  return out;
}
/** Adds what we saw ourselves after the source's own history ends. */
export function extend(history: Stretch[], own: Stretch[]): Stretch[] {
  const end = history.at(-1)?.[1] ?? -Infinity;
  return tidy([
    ...history,
    ...own.filter((s) => s[1] > end).map(([a, b, p]) => [Math.max(a, end + 1), b, p] as Stretch),
  ]);
}
/** Price records often stop a few days early, or hold this morning's price. What we just read counts for the day we read it. */
export function withReading(history: Stretch[], price: number, day: number): Stretch[] {
  const end = history.at(-1)?.[1];
  return end === undefined || end > day ? history : tidy([...history, [day, day, price]]);
}
/** The price on a day, or null when nobody looked. A gap of up to `carry` days keeps the last price. */
export function priceOn(h: Stretch[], day: number, carry = 3): number | null {
  let lo = 0,
    hi = h.length - 1,
    at = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (h[m]![0] <= day) {
      at = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  if (at < 0) return null;
  const s = h[at]!;
  if (day <= s[1]) return s[2];
  const next = h[at + 1];
  return day - s[1] <= carry || (next && next[0] - s[1] <= 9) ? s[2] : null;
}
/** One price per day for the last `n` days, oldest first. */
export const calendar = (h: Stretch[], end: number, n = 180): (number | null)[] =>
  Array.from({ length: n }, (_, i) => priceOn(h, end - n + 1 + i));
