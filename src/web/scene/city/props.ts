import { type Dice, type Kit, oneOf, points } from './kit';

/** Everything that people keep on their roofs. x and z are the middle, y is the roof it stands on. */

/** A light that shines past its own edges: where it is and how big the shine is. */
export type Bulb = [x: number, y: number, z: number, size: number];

export const CLOTH = ['#ff5d8f', '#fffaf0', '#2bb3a0', '#ffc530', '#5b7fe0', '#f58a3c', '#f3f7f6', '#d3145c'];
const STEEL = '#7a828a',
  WOOD = '#7d4f33';

const TANK = points(
  '0,0 0.33,0 0.33,0.14 0.355,0.155 0.33,0.17 0.33,0.34 0.355,0.355 0.33,0.37 0.33,0.55 0.355,0.565 0.3,0.6 0.14,0.72 0.14,0.78 0,0.79',
);
/** The black plastic water tank, on a stand. */
export function tank(kit: Kit, x: number, y: number, z: number, size: number): void {
  for (const [dx, dz] of points('-0.26,-0.26 0.26,-0.26 -0.26,0.26 0.26,0.26'))
    kit.rod(
      [x + dx * size, y, z + dz * size],
      [x + dx * size, y + 0.34 * size, z + dz * size],
      0.028 * size,
      '#6d5a4d',
    );
  kit.box(x, y + 0.32 * size, z, 0.72 * size, 0.05 * size, 0.72 * size, '#8a7463');
  kit.spin(x, y + 0.37 * size, z, scaled(TANK, size), '#2b2f36', { sides: 18 });
  kit.rod([x + 0.34 * size, y, z], [x + 0.34 * size, y + 0.6 * size, z], 0.02 * size, '#c9c2b6'); // its pipe
}
const scaled = (profile: [number, number][], size: number) =>
  profile.map(([r, h]): [number, number] => [r * size, h * size]);

/** The little room at the top of the stairs, with a lamp by the door. */
export function cabin(
  kit: Kit,
  x: number,
  y: number,
  z: number,
  width: number,
  color: string,
  random: Dice,
  bulbs: Bulb[],
): void {
  kit.box(x, y, z, width, 0.98, 1.1, color, { skip: 'u' });
  kit.box(x, y + 0.98, z, width + 0.16, 0.07, 1.24, '#8d7b69');
  const door = x + (random() - 0.5) * width * 0.4;
  kit.box(door, y, z + 0.555, 0.4, 0.74, 0.03, random() < 0.5 ? '#2f6f68' : '#8c3b2c');
  kit.box(door, y + 0.78, z + 0.65, 0.56, 0.035, 0.24, '#6e5a4c');
  kit.box(door + 0.32, y + 0.62, z + 0.57, 0.07, 0.09, 0.06, '#ffd98a', { extra: 2.2 });
  bulbs.push([door + 0.32, y + 0.66, z + 0.66, 0.6]);
}

export function dish(kit: Kit, x: number, y: number, z: number, size: number): void {
  const bowl: [number, number][] = [
    [0.02, 0],
    [0.15 * size, 0.03],
    [0.25 * size, 0.09],
    [0.3 * size, 0.16],
  ];
  kit.rod([x, y, z], [x, y + 0.42 * size, z], 0.024, STEEL);
  kit.spin(x, y + 0.42 * size, z, bowl, '#dfe5e6', { sides: 16, lean: 1.1 });
  kit.rod([x, y + 0.42 * size, z], [x + 0.3 * size, y + 0.72 * size, z + 0.1], 0.012, STEEL);
}

export function aerial(kit: Kit, x: number, y: number, z: number): void {
  const METAL = '#5b6269';
  kit.rod([x, y, z], [x, y + 1.25, z], 0.018, METAL);
  for (let i = 0; i < 4; i++) {
    const half = 0.22 - i * 0.03,
      height = y + 0.86 + i * 0.1;
    kit.rod([x - half, height, z], [x + half, height, z], 0.01, METAL);
  }
}

const LEAVES = ['#3f8f55', '#5aa564', '#2f7a50', '#79b356'],
  FLOWERS = ['#ff5d8f', '#ffc530', '#fff2e8'];
/** A row of plants in clay pots. A third of them have long leaves, the others are bushes, and some of those flower. */
export function pots(kit: Kit, x: number, y: number, z: number, count: number, random: Dice, scale = 1): void {
  for (let i = 0; i < count; i++) {
    const at = x + i * 0.3 * scale,
      size = (0.75 + random() * 0.45) * scale,
      clay = scaled(points('0,0 0.08,0 0.115,0.17 0.13,0.17 0.13,0.2 0,0.2'), size);
    kit.spin(at, y, z, clay, '#b5573a', { sides: 10 });
    const green = oneOf(LEAVES, random),
      kind = random();
    if (kind < 0.35) {
      for (let j = 0; j < 7; j++) {
        const angle = (j / 7) * Math.PI * 2,
          leaf: [number, number][] = [
            [-0.025, 0],
            [0.025, 0],
            [0, 0.42 * size],
          ];
        kit.sheet(
          leaf,
          at + Math.cos(angle) * 0.05,
          y + 0.18 * size,
          z + Math.sin(angle) * 0.05,
          green,
          0,
          Math.cos(angle * 2) * 0.6,
        );
      }
      continue;
    }
    kit.ball(at, y + 0.34 * size, z, 0.15 * size, green, { sides: 8 });
    kit.ball(at + 0.08 * size, y + 0.45 * size, z + 0.03, 0.1 * size, green, { sides: 7 });
    kit.ball(at - 0.09 * size, y + 0.42 * size, z - 0.02, 0.11 * size, green, { sides: 7 });
    if (kind > 0.7)
      for (let j = 0; j < 5; j++) {
        const fx = at + (random() - 0.5) * 0.26 * size,
          fy = y + (0.36 + random() * 0.18) * size;
        kit.ball(fx, fy, z + 0.12 * size, 0.032 * size, FLOWERS[j % 3]!, { sides: 6 });
      }
  }
}

const SHIRT = points(
    '0,0 0.09,-0.02 0.15,-0.05 0.21,-0.02 0.3,0 0.38,-0.12 0.3,-0.16 0.28,-0.42 0.02,-0.42 0,-0.16 -0.08,-0.12',
  ),
  WAIST = points('0,0 0.24,0 0.24,-0.1 0,-0.1'),
  LEFT_LEG = points('0,-0.09 0.11,-0.09 0.1,-0.5 0,-0.5'),
  RIGHT_LEG = points('0.13,-0.09 0.24,-0.09 0.24,-0.5 0.14,-0.5'),
  SHEET = points('0,0 0.46,0 0.46,-0.56 0,-0.56'),
  HEM = points('0,-0.48 0.46,-0.48 0.46,-0.52 0,-0.52');
/** A washing line with shirts, trousers and bed sheets. A negative `extra` makes them move in the wind. */
export function washing(kit: Kit, x: number, y: number, z: number, width: number, random: Dice): void {
  const height = 0.95,
    left = x - width / 2,
    right = x + width / 2,
    rope = (part: number) => y + height - 0.1 * (1 - (2 * part - 1) ** 2);
  for (const post of [left, right]) kit.rod([post, y, z], [post, y + height + 0.05, z], 0.022, '#7b6a5c');
  for (let i = 0; i < 8; i++)
    kit.rod(
      [left + (width * i) / 8, rope(i / 8), z],
      [left + (width * (i + 1)) / 8, rope((i + 1) / 8), z],
      0.007,
      '#e9e2d4',
    );
  let part = 0.07; // how far along the line we are, from 0 to 1
  while (part < 0.86) {
    const color = oneOf(CLOTH, random),
      kind = random(),
      wide = kind < 0.4 ? 0.3 : kind < 0.75 ? 0.24 : 0.46,
      top = rope(part + wide / width / 2),
      at = left + part * width;
    if (part + wide / width > 0.96) break;
    if (kind < 0.4) kit.sheet(SHIRT, at, top, z, color, -0.7);
    else if (kind < 0.75) {
      kit.sheet(WAIST, at, top, z, color, -0.6);
      kit.sheet(LEFT_LEG, at, top, z, color, -0.8);
      kit.sheet(RIGHT_LEG, at, top, z, color, -0.8);
    } else {
      kit.sheet(SHEET, at, top, z, color, -0.95);
      kit.sheet(HEM, at, top, z + 0.006, '#ffc530', -0.95);
    }
    part += wide / width + 0.035;
  }
}

/** Two solar panels, tilted to the sun. */
export function solar(kit: Kit, x: number, y: number, z: number): void {
  const tilt = -0.55;
  for (const at of [x, x + 0.62]) {
    kit.rod([at, y, z - 0.18], [at, y + 0.42, z - 0.18], 0.02, STEEL);
    kit.box(at, y + 0.14, z + 0.06, 0.56, 0.03, 0.74, '#1c3557', { tilt });
    for (let i = -1; i <= 1; i++) kit.box(at + i * 0.17, y + 0.172, z + 0.05, 0.012, 0.006, 0.72, '#8fb1d6', { tilt });
  }
}

/** A charpai, for sleeping under the stars. */
export function cot(kit: Kit, x: number, y: number, z: number, random: Dice): void {
  for (const [dx, dz] of points('-0.4,-0.2 0.4,-0.2 -0.4,0.2 0.4,0.2'))
    kit.box(x + dx, y, z + dz, 0.05, 0.26, 0.05, WOOD);
  kit.box(x, y + 0.2, z, 0.86, 0.05, 0.46, '#d8b98c');
  kit.box(x, y + 0.25, z, 0.8, 0.045, 0.4, oneOf(CLOTH, random));
  kit.box(x - 0.3, y + 0.28, z, 0.18, 0.06, 0.32, '#fff5e4');
}

export function pigeonhole(kit: Kit, x: number, y: number, z: number): void {
  kit.box(x, y + 0.2, z, 0.62, 0.5, 0.4, '#c58d5a');
  kit.box(x, y + 0.7, z, 0.74, 0.05, 0.52, '#8c4a34');
  for (let i = 0; i < 6; i++) {
    const column = i % 3,
      row = (i / 3) | 0;
    kit.box(x - 0.19 + column * 0.19, y + 0.27 + row * 0.21, z + 0.205, 0.11, 0.13, 0.01, '#33231c');
  }
  kit.box(x, y, z, 0.08, 0.2, 0.08, WOOD);
}

const FISH_BODY = points('-0.3,0 0.1,0.22 0.36,0 0.1,-0.22'),
  FISH_TAIL = points('0,0 0.2,0.17 0.2,-0.17');
/** An advertisement, for sweets or for fish. */
export function hoarding(kit: Kit, x: number, y: number, z: number, width: number, random: Dice, bulbs: Bulb[]): void {
  const FRAME = '#5b5048',
    color = oneOf(['#d3145c', '#00897b', '#e08a00', '#3f5fc0'], random);
  for (const side of [-1, 1]) {
    const post = x + side * width * 0.36;
    kit.rod([post, y, z], [post, y + 1.45, z], 0.035, FRAME);
    kit.rod([post, y, z - 0.5], [post, y + 0.9, z], 0.022, FRAME);
  }
  kit.box(x, y + 0.55, z + 0.03, width, 0.95, 0.06, '#4b423b');
  kit.box(x, y + 0.6, z + 0.065, width - 0.1, 0.85, 0.01, color, { extra: 0.55 });
  if (random() < 0.5) {
    for (let i = 0; i < 3; i++)
      kit.ball(x - width * 0.26 + i * width * 0.26, y + 1.02, z + 0.08, 0.13, '#ffe08a', { extra: 0.6, sides: 12 });
    kit.box(x, y + 0.68, z + 0.08, width * 0.62, 0.09, 0.01, '#fff6e2', { extra: 0.6 });
  } else {
    kit.sheet(FISH_BODY, x - 0.05, y + 1.06, z + 0.08, '#ffb066', 0.7);
    kit.sheet(FISH_TAIL, x + 0.24, y + 1.06, z + 0.082, '#ffb066', 0.7);
    kit.box(x, y + 0.68, z + 0.08, width * 0.5, 0.08, 0.01, '#fff6e2', { extra: 0.6 });
  }
  bulbs.push([x, y + 1, z + 0.3, 1.5]);
}

/** A balcony with railings. Some have plants, some have washing over the rail. */
export function balcony(kit: Kit, x: number, y: number, wall: number, chance: number, random: Dice): void {
  const RAIL = '#5d4c40',
    width = 0.66;
  kit.box(x, y, wall + 0.17, width, 0.05, 0.34, '#cbb79b');
  kit.box(x, y + 0.3, wall + 0.33, width, 0.03, 0.03, RAIL);
  kit.box(x - width / 2 + 0.015, y + 0.3, wall + 0.17, 0.03, 0.03, 0.32, RAIL);
  kit.box(x + width / 2 - 0.015, y + 0.3, wall + 0.17, 0.03, 0.03, 0.32, RAIL);
  for (let i = 0; i <= 6; i++)
    kit.box(x - width / 2 + 0.02 + (i * (width - 0.04)) / 6, y + 0.05, wall + 0.33, 0.014, 0.26, 0.014, RAIL);
  if (chance < 0.32) pots(kit, x - 0.16, y + 0.05, wall + 0.2, 2, random);
  else if (chance < 0.5) {
    const towel = points('0,0 0.3,0 0.3,-0.34 0,-0.34');
    kit.sheet(towel, x - 0.2, y + 0.34, wall + 0.36, CLOTH[((chance * 50) % 8) | 0]!, -0.4);
  }
}

/** An air conditioner under a window. */
export function cooler(kit: Kit, x: number, y: number, wall: number): void {
  kit.box(x + 0.12, y - 0.47, wall + 0.11, 0.27, 0.17, 0.2, '#e4e6e1');
  kit.box(x + 0.09, y - 0.445, wall + 0.212, 0.13, 0.12, 0.006, '#59636a');
  kit.box(x + 0.21, y - 0.445, wall + 0.212, 0.05, 0.12, 0.006, '#aab3b3');
}

/** Where the lowest price is, somebody sells fish: a table with ice, a few fish and a lamp. */
export function fishStall(kit: Kit, x: number, y: number, z: number): void {
  for (const [dx, dz] of points('-0.42,-0.2 0.42,-0.2 -0.42,0.2 0.42,0.2'))
    kit.box(x + dx, y, z + dz, 0.05, 0.3, 0.05, WOOD);
  kit.box(x, y + 0.28, z, 1, 0.09, 0.54, '#2f7f8c');
  kit.box(x, y + 0.36, z, 0.92, 0.04, 0.46, '#e9f4f6', { extra: 0.12 });
  for (let i = 0; i < 4; i++) {
    const at = x - 0.32 + i * 0.21;
    kit.ball(at, y + 0.43, z + 0.02, 0.055, ['#8fa9b8', '#e58b62', '#9db4bf', '#d97f6a'][i]!, { sides: 8, tall: 0.6 });
    kit.box(at, y + 0.41, z - 0.12, 0.08, 0.025, 0.09, '#7d97a6');
    kit.box(at, y + 0.41, z + 0.09, 0.05, 0.025, 0.12, '#a9bfca');
  }
}
