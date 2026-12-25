import { Data3DTexture, LinearFilter, RepeatWrapping, RGFormat, UnsignedByteType } from 'three';

const SIZE = 96, // points along each side of the block
  HAIRS = 24, // hairs along each side
  THICK = 2.7;
let strands: Data3DTexture | null = null;

/**
 * Hairs seen end-on, as a block that repeats in every direction.
 * Red says how tall the hair is at that point, green is a random number that belongs to the hair.
 */
export function strandTexture(): Data3DTexture {
  if (strands) return strands;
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
    const cx = near(hair % HAIRS),
      cy = near(((hair / HAIRS) | 0) % HAIRS),
      cz = near((hair / HAIRS ** 2) | 0),
      tall = 0.62 + 0.38 * random(),
      own = (random() * 255) | 0;
    // Only the points inside the ball are visited. This runs while the page is starting, so it has to be quick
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
  strands = new Data3DTexture(block, SIZE, SIZE, SIZE);
  strands.format = RGFormat;
  strands.type = UnsignedByteType;
  strands.minFilter = strands.magFilter = LinearFilter;
  strands.wrapS = strands.wrapT = strands.wrapR = RepeatWrapping;
  strands.unpackAlignment = 1;
  strands.needsUpdate = true;
  return strands;
}
