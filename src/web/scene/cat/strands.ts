import { Data3DTexture, LinearFilter, RepeatWrapping, RGFormat, UnsignedByteType } from 'three';
import { breathe } from '../prepare';

const SIZE = 96, // points along each side of the block
  HAIRS = 24, // hairs along each side
  THICK = 2.7,
  LAYERS = 4; // of hairs, before the page gets a turn again
let strands: Data3DTexture | null = null,
  coming: Promise<void> | null = null;

/**
 * Hairs seen end-on, as a block that repeats in every direction.
 * Red says how tall the hair is at that point, green is a random number that belongs to the hair.
 */
function* grow(): Generator<void, Data3DTexture> {
  const block = new Uint8Array(SIZE ** 3 * 2),
    apart = SIZE / HAIRS,
    wrap = (at: number) => (at + SIZE) % SIZE;
  let seed = 1234567;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return ((seed >>> 8) & 0xffff) / 65536;
  };
  const near = (cell: number) => (cell + 0.5 + (random() - 0.5) * 0.9) * apart;
  for (let hair = 0; hair < HAIRS ** 3; hair++) {
    if (hair && hair % (LAYERS * HAIRS ** 2) === 0) yield;
    const cx = near(hair % HAIRS),
      cy = near(((hair / HAIRS) | 0) % HAIRS),
      cz = near((hair / HAIRS ** 2) | 0),
      tall = 0.62 + 0.38 * random(),
      own = (random() * 255) | 0;
    // Only the points inside the ball are visited
    for (let z = Math.ceil(cz - THICK); z <= cz + THICK; z++) {
      const slab = wrap(z) * SIZE * SIZE;
      for (let y = Math.ceil(cy - THICK); y <= cy + THICK; y++) {
        const away = (z - cz) ** 2 + (y - cy) ** 2;
        if (away >= THICK * THICK) continue;
        const row = slab + wrap(y) * SIZE,
          half = Math.sqrt(THICK * THICK - away);
        for (let x = Math.ceil(cx - half); x <= cx + half; x++) {
          const height = (tall * (1 - Math.sqrt((x - cx) ** 2 + away) / THICK) * 255) | 0,
            at = (row + wrap(x)) * 2;
          if (height <= block[at]!) continue;
          block[at] = height;
          block[at + 1] = own;
        }
      }
    }
  }
  const texture = new Data3DTexture(block, SIZE, SIZE, SIZE);
  texture.format = RGFormat;
  texture.type = UnsignedByteType;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** Makes the hairs a few layers at a time, because it takes a while and the page is only just starting. */
export const growStrands = (): Promise<void> => (coming ??= growSlowly());
async function growSlowly(): Promise<void> {
  const growing = grow();
  let step = growing.next();
  while (!step.done) {
    await breathe();
    step = growing.next();
  }
  strands ??= step.value;
}
/** The same block for everything that has hairs. It's made at once if nobody asked for it earlier. */
export function strandTexture(): Data3DTexture {
  if (strands) return strands;
  const growing = grow();
  let step = growing.next();
  while (!step.done) step = growing.next();
  return (strands = step.value);
}
