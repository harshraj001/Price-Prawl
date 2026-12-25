/** What a building looks like. The shader paints the windows and build.ts hangs things under them, so both use these sizes. */
interface Style {
  /** How far apart the windows are. */
  every: [width: number, height: number];
  /** Half a window, as part of that space. */
  half: [width: number, height: number];
}
export const STYLES: Style[] = [
  { every: [0.74, 0.74], half: [0.31, 0.33] },
  { every: [0.86, 0.7], half: [0.36, 0.27] },
  { every: [0.66, 0.8], half: [0.27, 0.33] },
  { every: [0.56, 0.62], half: [0.43, 0.4] },
  { every: [0.62, 0.72], half: [0.29, 0.31] },
];
/** Their places in the list. */
export const BALCONIES = 0,
  DECO = 1,
  BRICK = 2,
  OFFICE = 3,
  PLAIN = 4;
