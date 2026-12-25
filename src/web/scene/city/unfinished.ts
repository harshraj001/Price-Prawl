import type { Site, Wing } from './build';
import { points } from './kit';
import { pictureOf } from './signs';

const CONCRETE = '#b3aea4',
  EDGE = '#c6c1b6',
  SHADOW = '#8f8a82',
  STEEL = '#8a5a44',
  BAMBOO = '#b08d57',
  BRICKS = '#b0705a',
  TIN = ['#7f9aa3', '#8ea6ab', '#758f98'];

/**
 * Days that nobody recorded are a house nobody has finished: concrete floors on columns, some walls, steel bars on
 * top, bamboo poles and a green net. Its colours are quiet, because it isn't a price.
 */
export function unfinished(site: Site, z: number, wing: Wing, depth: number): void {
  const { solid, net, signs, random } = site,
    { left, right, width, height } = wing,
    middle = (left + right) / 2,
    storeys = Math.max(2, Math.round((height - 0.1) / 0.95)),
    storey = height / storeys,
    bays = Math.max(1, Math.round((width - 0.2) / 1.05)),
    bay = (width - 0.24) / bays,
    column = (i: number) => left + 0.12 + bay * i,
    back = z - depth;

  // the wall behind it, so that the street has no holes
  solid.box(middle, 0, back + 0.4, width - 0.06, height - 0.1, 0.05, SHADOW, { skip: 'btu' });
  for (let floor = 1; floor <= storeys; floor++) {
    const y = storey * floor;
    solid.box(middle, y - 0.13, z - depth / 2, width - 0.04, 0.13, depth, EDGE, { skip: 'b' });
    solid.box(middle, y - 0.2, z - 0.1, width - 0.1, 0.08, 0.14, CONCRETE, { skip: 'bt' }); // the beam under it
  }
  for (let i = 0; i <= bays; i++) {
    const x = column(i);
    solid.box(x, 0, z - 0.1, 0.17, height - 0.1, 0.17, CONCRETE, { skip: 'btu' });
    solid.box(x, 0, z - depth * 0.55, 0.15, height - 0.1, 0.15, SHADOW, { skip: 'btu' });
    // steel for the next storey
    for (const [dx, dz] of points('-0.05,-0.05 0.05,-0.05 -0.05,0.05 0.05,0.05')) {
      const lean = (random() - 0.5) * 0.05,
        up = 0.3 + random() * 0.16;
      for (const deep of [z - 0.1, back + 0.5])
        solid.rod([x + dx, height, deep + dz], [x + dx + lean, height + up, deep + dz], 0.009, STEEL);
    }
  }
  // walls that are half done
  for (let floor = 0; floor < storeys; floor++)
    for (let i = 0; i < bays; i++) {
      const chance = random(),
        x = column(i) + bay / 2,
        y = storey * floor;
      if (floor === 0 || chance > 0.62) continue;
      const rows = 1 + Math.floor(random() * 5),
        high = Math.min(storey - 0.22, rows * 0.13);
      for (let row = 0; row * 0.13 < high; row++)
        solid.box(
          x + (row % 2 ? 0.02 : -0.02),
          y + row * 0.13,
          z - 0.13,
          bay - 0.2 - row * 0.02,
          0.12,
          0.09,
          row % 2 ? BRICKS : '#a5664f',
          { skip: 'bu' },
        );
    }

  // bamboo, tied together
  const out = z + 0.17,
    poles = Math.max(2, Math.round(width / 0.72));
  for (let i = 0; i <= poles; i++) {
    const x = left + 0.05 + ((width - 0.1) * i) / poles;
    solid.rod([x, 0, out], [x + (random() - 0.5) * 0.05, height + 0.12 + random() * 0.35, out], 0.021, BAMBOO);
  }
  for (let floor = 1; floor <= storeys; floor++) {
    const y = storey * floor - 0.32;
    solid.rod([left - 0.04, y, out + 0.03], [right + 0.04, y + (random() - 0.5) * 0.06, out + 0.03], 0.018, BAMBOO);
  }
  solid.rod(
    [left + 0.1, 1.1, out + 0.05],
    [left + Math.min(width - 0.1, 1.5), height - 0.4, out + 0.05],
    0.016,
    BAMBOO,
  );

  // the net, with a gap where somebody pulled it aside
  const open = 0.5 + random() * 0.35,
    first = width * (0.3 + random() * 0.35),
    top = height - 0.28;
  if (first > 0.3) net.drape(left + 0.06, top, out + 0.06, first, top - 1.05, '#5fa184');
  if (width - first - open > 0.3)
    net.drape(
      left + first + open,
      top - storey * 0.5,
      out + 0.06,
      width - first - open - 0.06,
      top - storey * 0.5 - 1,
      '#69aa8b',
    );

  // a fence of tin sheets with posters
  const sheets = Math.round(width / 0.36);
  for (let i = 0; i < sheets; i++) {
    const x = left + (width * (i + 0.5)) / sheets;
    solid.box(x, 0, z + 0.3, width / sheets - 0.015, 0.8 + (i % 3) * 0.02, 0.03, TIN[(i * 2 + (i >> 1)) % 3]!, {
      skip: 'b',
    });
    solid.box(x, 0, z + 0.32, 0.03, 0.8, 0.02, '#a9bcc1', { skip: 'bt' });
  }
  const INKS = ['#8a3350', '#2f6b66', '#a5662a', '#3f5688'],
    posters = Math.max(1, Math.floor(width / 1.3));
  for (let i = 0; i < posters; i++) {
    const at = left + (width * (i + 0.5)) / posters + (random() - 0.5) * 0.3,
      ink = INKS[(random() * 4) | 0]!,
      picture = (random() * 4) | 0;
    for (const dx of random() < 0.5 ? [0] : [-0.19, 0.19])
      signs.put([at + dx, 0.45, z + 0.336], 0.34, 0.42, ink, '#e9dcc0', pictureOf(picture));
  }

  // bricks and a hoist on the top floor
  const pile = left + width * (0.3 + random() * 0.4);
  for (let i = 0; i < 3; i++) solid.box(pile, height + i * 0.09, z - depth * 0.62, 0.46 - i * 0.1, 0.085, 0.3, BRICKS);
  if (width > 1.6) {
    const x = left + width * 0.78,
      deep = z - depth * 0.45;
    solid.rod([x, height, deep], [x, height + 1.25, deep], 0.035, '#c39a3a');
    solid.rod([x + 0.35, height + 1.02, deep], [x - 0.85, height + 1.3, deep], 0.028, '#c39a3a');
    solid.rod([x, height + 0.6, deep], [x - 0.45, height + 1.2, deep], 0.016, '#c39a3a');
    solid.rod([x - 0.8, height + 1.28, deep], [x - 0.8, height + 0.62, deep], 0.007, '#4a4540');
    solid.spin(x - 0.8, height + 0.44, deep, points('0.06,0 0.09,0.17 0,0.17'), '#6d7478', { sides: 8 });
    solid.box(x + 0.33, height + 0.88, deep, 0.17, 0.2, 0.14, SHADOW);
  }
}
