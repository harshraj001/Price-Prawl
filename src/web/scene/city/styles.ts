/** What a building looks like. The shader paints the windows and fronts.ts hangs things on them, so both use these sizes. */
interface Style {
  /** How far apart the windows are at least, in units. They spread out to fill the wall. */
  every: [width: number, height: number];
  /** Half a window, in units. */
  half: [width: number, height: number];
  /** Fits two windows into the narrowest house. */
  slim?: boolean;
}
export const STYLES: Style[] = [
  { every: [0.82, 0.86], half: [0.2, 0.28] },
  { every: [0.88, 0.78], half: [0.27, 0.2] },
  { every: [0.68, 0.84], half: [0.16, 0.27], slim: true },
  { every: [0.62, 0.72], half: [0.26, 0.24] },
  { every: [0.68, 0.8], half: [0.17, 0.23], slim: true },
  { every: [0.72, 0.9], half: [0.18, 0.29], slim: true },
  { every: [0.92, 0.84], half: [0.18, 0.25] },
];
/** Their places in the list. */
export const BALCONIES = 0,
  DECO = 1,
  BRICK = 2,
  OFFICE = 3,
  PLAIN = 4,
  HAVELI = 5,
  SHUTTERS = 6;

/** The parts of a front without windows: beside them, under the cornice, and the shops below. */
export const SIDE = 0.12,
  TOP = 0.4,
  BASE = 1.5;

export interface Grid {
  columns: number;
  storeys: number;
  /** From one window to the next. */
  size: [width: number, height: number];
}
/** How the windows spread over a wall. walls.ts does the same sum. */
export function gridOf(style: number, width: number, height: number): Grid {
  const [w, h] = STYLES[style]!.every,
    columns = Math.max(width > 1.05 ? 2 : 1, Math.floor((width - SIDE * 2) / w)),
    storeys = Math.max(1, Math.floor((height - TOP - BASE) / h));
  return { columns, storeys, size: [(width - SIDE * 2) / columns, (height - TOP - BASE) / storeys] };
}
