import { type Dice, type Kit, points } from './kit';
import { VIEW } from './view';

/** Four rows of far buildings, each further away and deeper in the haze. */
const ROWS = [
  { z: -5.5, haze: 0.02, high: 5.6 },
  { z: -9, haze: 0.3, high: 6.5 },
  { z: -14, haze: 0.55, high: 7.2 },
  { z: -20, haze: 0.76, high: 7.9 },
];
const WHITE = '#ffffff', // the shader gives them their colour
  TANK = points('0.3,0 0.3,0.42 0.1,0.55 0,0.56');

/** `wide` says how many units the view spans at a distance. */
export function skyline(kit: Kit, across: number, wide: (z: number) => number, random: Dice): void {
  ROWS.forEach(({ z, haze, high }, row) => {
    const span = wide(z),
      end = across / 2 + span / 2 + 1;
    let x = across / 2 - span / 2 - 1;
    while (x < end) {
      const width = (0.9 + random() * 1.7) * (1 + row * 0.18),
        seen = high * (0.62 + random() * 0.38) - row * 0.1, // how high it should look from here
        y = VIEW.eye - (VIEW.eye - seen) * (span / across),
        extra = haze + random() * 0.06,
        middle = x + width / 2;
      kit.box(middle, -20, z, width - 0.04, y + 20, 1.6, WHITE, { extra, skip: 'ub' });
      const kind = random();
      if (kind < 0.16) kit.spin(middle, y, z, dome(width), WHITE, { sides: 14, extra });
      else if (kind < 0.3) {
        kit.box(middle, y, z, width * 0.55, 0.7, 1.1, WHITE, { extra });
        kit.rod([middle, y + 0.7, z], [middle, y + 2.1, z], 0.035, WHITE, extra);
      } else if (kind < 0.46) kit.box(x + width * 0.3, y, z, width * 0.35, 0.42, 0.9, WHITE, { extra });
      else if (kind < 0.52 && row > 0) crane(kit, x, y, z, extra);
      else if (kind < 0.62) kit.spin(x + width * 0.6, y, z, TANK, WHITE, { sides: 10, extra });
      x += width + (random() < 0.12 ? 0.5 : 0);
    }
  });
}
const dome = (width: number): [number, number][] => [
  [width * 0.36, 0],
  [width * 0.36, 0.18],
  [width * 0.38, 0.4],
  [width * 0.3, 0.72],
  [width * 0.14, 0.95],
  [0.03, 1.05],
  [0.02, 1.5],
  [0, 1.52],
];
function crane(kit: Kit, x: number, y: number, z: number, extra: number): void {
  kit.rod([x + 0.4, y, z], [x + 0.4, y + 2.2, z], 0.06, WHITE, extra);
  kit.rod([x - 0.7, y + 1.95, z], [x + 2.2, y + 2.05, z], 0.05, WHITE, extra);
  kit.rod([x + 0.4, y + 2.6, z], [x + 2.1, y + 2.05, z], 0.02, WHITE, extra);
  kit.rod([x + 1.7, y + 2, z], [x + 1.7, y + 1.2, z], 0.02, WHITE, extra);
}
