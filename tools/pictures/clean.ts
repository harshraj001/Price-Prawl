/** Turns what the rays saw into a picture: takes the last grain out, sets the tone and works out what is see-through. */

const toLight = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** Khronos' neutral tone mapping, the one the cats have. */
function tone(color: number[]): number[] {
  const start = 0.8 - 0.04,
    low = Math.min(...color),
    off = low < 0.08 ? low - 6.25 * low * low : 0.04,
    c = color.map((v) => v - off),
    peak = Math.max(...c);
  if (peak < start) return c;
  const d = 1 - start,
    top = 1 - (d * d) / (peak + d - start),
    g = 1 - 1 / (0.15 * (peak - top) + 1);
  return c.map((v) => ((v * top) / peak) * (1 - g) + top * g);
}

/** Averages each pixel with those around it that look alike, so edges stay sharp. */
function smooth(from: Float32Array, size: number, width: number, height: number, reach: number, alike: number) {
  const to = new Float32Array(from.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * size,
        sum = [0, 0, 0, 0];
      let all = 0;
      for (let b = Math.max(0, y - reach); b <= Math.min(height - 1, y + reach); b++)
        for (let a = Math.max(0, x - reach); a <= Math.min(width - 1, x + reach); a++) {
          const other = (b * width + a) * size;
          let apart = 0;
          for (let i = 0; i < size; i++) apart += (from[at + i]! - from[other + i]!) ** 2;
          const weight = Math.exp(-apart / alike ** 2 - ((a - x) ** 2 + (b - y) ** 2) / (reach * reach));
          all += weight;
          for (let i = 0; i < size; i++) sum[i]! += from[other + i]! * weight;
        }
      for (let i = 0; i < size; i++) to[at + i] = sum[i]! / all;
    }
  return to;
}

/** The gold of the page, in light and in dark: what one see-through picture has to look right on. */
const PAGE = [0.93, 0.66, 0.16];
const toPlain = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** `light` is what each pixel shines with, `through` how much of the page behind it gets through. Both start at the bottom. */
export function clean(light: Float32Array, through: Float32Array, width: number, height: number, rays: number) {
  const behind = PAGE.map(toPlain),
    bare = tone(behind).map((v) => toLight(Math.max(0, v))); // the page itself keeps its color
  let seen = new Float32Array(width * height * 4),
    open = new Float32Array(width * height);
  const floor = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = ((height - 1 - y) * width + x) * 4,
        to = (y * width + x) * 4,
        past = [0, 1, 2].map((i) => through[from + i]! / rays),
        color = tone([0, 1, 2].map((i) => light[from + i]! / rays + past[i]! * behind[i]!));
      const clear = Math.min(1, (past[0]! + past[1]! + past[2]!) / 3) ** (1 / 2.2);
      for (let i = 0; i < 3; i++) seen[to + i] = toLight(Math.max(0, color[i]!)) + (PAGE[i]! - bare[i]!) * clear;
      seen[to + 3] = clear;
      // Glass takes more red than green. Where both are the same there is only the shadow on the floor
      floor[to / 4] = +(
        clear > 0.3 &&
        past[1]! - past[0]! < 0.012 &&
        light[from]! / rays < 0.001 + (1 - past[0]!) * 0.06
      );
    }
  seen = smooth(smooth(seen, 4, width, height, 2, 0.11), 4, width, height, 3, 0.06);
  // How see-through it is may be a little off, because the color makes up for it. Even areas make a much smaller file
  for (let at = 0; at < open.length; at++) open[at] = seen[at * 4 + 3]!;
  open = smooth(smooth(open, 1, width, height, 5, 0.2), 1, width, height, 5, 0.12);
  const made = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < made.length; at += 4) {
    const shadow = floor[at / 4]!,
      own = 1 - open[at / 4]!,
      // In glass the color makes up for rounding, which saves many bytes. A shadow would show it as steps
      alpha = shadow ? own : Math.round(Math.max(own, 0.35) * 50) / 50;
    if (alpha < 0.004) continue;
    // Faint colors have to be exaggerated to be seen, and grain with them. So glass is never fainter than this, and shadow is one color
    for (let i = 0; i < 3; i++)
      made[at + i] = shadow ? [58, 36, 8][i]! : ((seen[at + i]! - (1 - alpha) * PAGE[i]!) / alpha) * 255;
    made[at + 3] = alpha * 255;
  }
  return made;
}
