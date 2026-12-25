import { type Dice, dice, Kit, oneOf, type Place, points, Walls } from './kit';
import {
  aerial,
  balcony,
  type Bulb,
  cabin,
  CLOTH,
  cooler,
  cot,
  dish,
  hoarding,
  pigeonhole,
  pots,
  solar,
  tank,
  washing,
} from './props';
import { skyline } from './skyline';
import { BALCONIES, BRICK, DECO, OFFICE, PLAIN, STYLES } from './styles';

/** One stretch of time at one price. a and b run from 0 to 1 across the view, y is the height of the roof in units. */
export interface Roof {
  a: number;
  b: number;
  y: number;
  /** Nobody recorded a price in this stretch. */
  gap?: boolean;
  /** The lowest price is here. */
  low?: boolean;
}
export interface Festival {
  a: number;
  b: number;
}
/** Everything that was built, and the places other things need to know about. */
export interface Built {
  walls: Walls;
  solid: Kit;
  far: Kit;
  bulbs: Bulb[];
  /** Where pigeons like to sit. */
  perches: Place[];
}
interface Site extends Built {
  random: Dice;
  /** How many units wide the view is. */
  across: number;
  /** The colour of the last house, so the next one gets another. */
  paint: number;
  /** What goes on the next roof, from LIFE. */
  prop: number;
}

/** Puts a street together from the roofs. The same seed always gives the same street. */
export function build(
  roofs: Roof[],
  across: number,
  seed: number,
  festivals: Festival[],
  { street, wide }: { street: boolean; wide: (z: number) => number },
): Built {
  const random = dice(seed),
    houses = share(roofs, across, random),
    site: Site = {
      walls: new Walls(),
      solid: new Kit(),
      far: new Kit(),
      bulbs: [],
      perches: [],
      random,
      across,
      paint: -1,
      prop: (random() * 9) | 0,
    };
  houses.forEach((wings, i) => house(site, wings, i, street));
  for (const festival of festivals) lights(site, roofs, festival);
  if (street) road(site);
  skyline(site.far, across, wide, random);
  return site;
}

/** Neighbouring stretches become one house with a stepped roof, unless it would get too wide. */
function share(roofs: Roof[], across: number, random: Dice): Roof[][] {
  const houses: Roof[][] = [];
  let wings: Roof[] = [],
    width = 0,
    enough = 1.7 + random() * 1.5;
  const finish = () => {
    houses.push(wings);
    wings = [];
    width = 0;
    enough = 1.7 + random() * 1.7;
  };
  for (const roof of roofs) {
    const more = (roof.b - roof.a) * across;
    if (wings.length && (wings[0]!.gap !== roof.gap || width + more > enough * 1.35)) finish();
    wings.push(roof);
    width += more;
    if (width >= enough) finish();
  }
  if (wings.length) houses.push(wings);
  return houses;
}

const PAINT = [
    '#d9b48a',
    '#c9785a',
    '#6fa8a0',
    '#d98d86',
    '#e0b04f',
    '#8fb0b8',
    '#e7d9bd',
    '#b5684e',
    '#7f9c84',
    '#cda3a0',
    '#e8c48c',
    '#5f8f95',
  ],
  ROOFING = ['#a9866a', '#b7a58c', '#9a6f58', '#8f9890', '#b08f78'];
/** How far back a house goes. */
const DEPTH = 3.4;

interface House {
  color: string;
  roofing: string;
  style: number;
  seed: number;
  /** Where its front wall stands. Houses aren't quite in line. */
  front: number;
  gap: boolean;
  odd: boolean;
}
/** A part of a house with its own height. `beside` is how high the house is to the left and right of it. */
interface Wing {
  left: number;
  right: number;
  width: number;
  height: number;
  beside: [left: number, right: number];
}

function house(site: Site, roofs: Roof[], index: number, street: boolean): void {
  const { random, across } = site;
  let paint = (random() * PAINT.length) | 0;
  if (paint === site.paint) paint = (paint + 5) % PAINT.length;
  site.paint = paint;
  const it: House = {
    color: PAINT[paint]!,
    roofing: oneOf(ROOFING, random),
    style: oneOf([BALCONIES, BALCONIES, DECO, BRICK, OFFICE, PLAIN, BALCONIES, DECO], random),
    seed: random() * 10 + index,
    front: -random() * 0.28,
    gap: !!roofs[0]!.gap,
    odd: index % 2 === 1,
  };
  roofs.forEach((roof, i) => {
    const left = roof.a * across,
      right = roof.b * across,
      width = right - left,
      wing: Wing = { left, right, width, height: roof.y, beside: [roofs[i - 1]?.y ?? 0, roofs[i + 1]?.y ?? 0] };
    if (width < 0.004) return;
    shell(site, it, wing);
    if (it.gap) return scaffolding(site, it, wing);
    if (width >= 0.5) underWindows(site, it, wing);
    if (width > 0.85) onTheRoof(site, it, wing);
  });
  const from = roofs[0]!.a * across,
    width = roofs.at(-1)!.b * across - from;
  if (street && !it.gap && width > 1) shops(site, it, from, width);
}

/** Walls, a flat roof and the low wall around it. */
function shell({ walls, solid }: Site, it: House, { left, right, width, height, beside }: Wing): void {
  const { front, gap, style, seed } = it,
    middle = (left + right) / 2,
    color = gap ? '#b9c4bd' : it.color,
    trim = gap ? '#aab5ae' : style === DECO ? '#efe4cd' : '#8f7f6d',
    sides = !gap && style === OFFICE ? OFFICE : PLAIN,
    lip = beside.map((next) => (next < height ? 0.05 : 0)) as [number, number];
  walls.face([left, 0, front], [1, 0, 0], width, height, [0, 0, 1], color, gap || width < 0.5 ? PLAIN : style, seed);
  if (beside[0] < height)
    walls.face(
      [left, beside[0], front - DEPTH],
      [0, 0, 1],
      DEPTH,
      height - beside[0],
      [-1, 0, 0],
      color,
      sides,
      seed + 1,
    );
  if (beside[1] < height)
    walls.face([right, beside[1], front], [0, 0, -1], DEPTH, height - beside[1], [1, 0, 0], color, sides, seed + 2);

  solid.box(middle, height - 0.02, front - DEPTH / 2, width, 0.03, DEPTH, gap ? '#c3cac4' : it.roofing, { skip: 'u' });
  solid.box(middle + (lip[1] - lip[0]) / 2, height - 0.13, front + 0.035, width + lip[0] + lip[1], 0.13, 0.13, trim);
  if (style === DECO && !gap && width > 0.5) solid.box(middle, height - 0.3, front + 0.02, width, 0.06, 0.07, trim);
  solid.box(middle, height, front - DEPTH + 0.06, width, 0.24, 0.1, trim);
  if (lip[0]) solid.box(left + 0.05, height, front - DEPTH / 2 - 0.35, 0.1, 0.17, DEPTH - 0.8, trim);
  if (lip[1]) solid.box(right - 0.05, height, front - DEPTH / 2 - 0.35, 0.1, 0.17, DEPTH - 0.8, trim);
}

/** A gap in the record is a house that isn't finished: bamboo poles and green netting. */
function scaffolding({ solid }: Site, { front }: House, { left, right, width, height }: Wing): void {
  const BAMBOO = '#a98855',
    net = height * 0.62;
  for (let x = left + 0.15; x < right; x += 0.62)
    solid.rod([x, 0, front + 0.16], [x, height + 0.35, front + 0.16], 0.026, BAMBOO);
  for (let y = 0.7; y < height + 0.2; y += 0.8)
    solid.rod([left, y, front + 0.18], [right, y + 0.04, front + 0.18], 0.022, BAMBOO);
  solid.sheet(points(`0,0 ${width},0 ${width},${net} 0,${net}`), left, height * 0.3, front + 0.13, '#7fb59a', -0.35);
}

/** Balconies, air conditioners and sunshades, where the shader paints the windows. */
function underWindows({ solid, random }: Site, { style, front, odd }: House, { left, width, height }: Wing): void {
  const [every, storey] = STYLES[style]!.every,
    columns = Math.floor((width - 0.22) / every),
    margin = (width - columns * every) / 2,
    storeys = Math.floor((height - 1.6) / storey);
  for (let column = 0; column < columns; column++)
    for (let row = 0; row < storeys; row++) {
      const x = left + margin + (column + 0.5) * every,
        y = height - 0.3 - (row + 0.5) * storey,
        chance = random();
      if (style === BALCONIES && (column + (odd ? 1 : 0)) % 2 === 0) balcony(solid, x, y - 0.36, front, chance, random);
      else if (chance < 0.13) cooler(solid, x, y, front);
      else if (chance < 0.3 && style !== OFFICE)
        solid.box(x, y + 0.335, front + 0.09, every * 0.82, 0.03, 0.2, '#a78f78');
    }
}

interface Spot {
  site: Site;
  it: House;
  x: number;
  y: number;
  /** The middle of the roof, from front to back. */
  z: number;
  /** How wide the roof is. */
  width: number;
}
/** What people keep on their roofs. It goes round in this order, so neighbours have different things. */
const LIFE: ((spot: Spot) => void)[] = [
  ({ site, x, y, z }) => tank(site.solid, x, y, z - 0.3, 1.05),
  ({ site, x, y, z, width }) =>
    width > 2.2
      ? washing(site.solid, x, y, z + 0.1, Math.min(2.3, width * 0.55), site.random)
      : dish(site.solid, x, y, z + 0.2, 1.1),
  ({ site, it, x, y, z, width }) =>
    cabin(site.solid, x, y, z - 0.75, Math.min(1.25, width * 0.6), it.color, site.random, site.bulbs),
  ({ site, it, x, y, width }) =>
    pots(site.solid, x - 0.4, y, it.front - 0.95, Math.min(4, Math.floor(width / 0.5)), site.random),
  ({ site, x, y, z, width }) =>
    width > 1.7
      ? hoarding(site.solid, x, y, z - 0.3, Math.min(1.8, width * 0.7), site.random, site.bulbs)
      : aerial(site.solid, x, y, z),
  ({ site, x, y, z }) => solar(site.solid, x - 0.3, y, z),
  ({ site, x, y, z }) => {
    tank(site.solid, x - 0.4, y, z - 0.5, 0.85);
    tank(site.solid, x + 0.4, y, z - 0.4, 0.85);
  },
  ({ site, x, y, z, width }) =>
    width > 1.5 ? cot(site.solid, x, y, z + 0.2, site.random) : dish(site.solid, x, y, z, 0.9),
  ({ site, it, x, y, z }) => {
    pigeonhole(site.solid, x, y, z - 0.1);
    site.perches.push([x + 0.5, y, it.front - 0.75]);
  },
];
function onTheRoof(site: Site, it: House, { left, width, height: y }: Wing): void {
  const { random } = site,
    things = Math.max(1, Math.min(4, Math.floor(width / 1.75)));
  for (let i = 0; i < things; i++) {
    const x = left + (width * (i + 0.5)) / things + (random() - 0.5) * 0.2;
    LIFE[site.prop++ % LIFE.length]!({ site, it, x, y, z: it.front - 1.5, width });
  }
  if (random() < 0.35) aerial(site.solid, left + 0.25 + random() * (width - 0.5), y, it.front - 2.6);
  if (random() < 0.4) site.perches.push([left + 0.3 + random() * (width - 0.6), y, it.front - 0.12]);
}

/** Lit shops with goods in the window and a striped awning. */
function shops({ solid, bulbs, random }: Site, { front }: House, from: number, width: number): void {
  const count = Math.max(1, Math.round(width / 1.7)),
    each = width / count,
    z = front + 0.05;
  for (let i = 0; i < count; i++) {
    const x = from + each * (i + 0.5),
      color = oneOf(['#d3145c', '#00897b', '#f59b1c', '#3f6fd8', '#8a5bd0'], random),
      inside = each - 0.14,
      left = x - inside / 2;
    solid.box(x, 0, z, each - 0.02, 1.2, 0.12, '#5a4a3f');
    solid.box(x, 0.06, z + 0.07, inside, 0.8, 0.01, oneOf(['#ffcf8a', '#ffe0ae', '#ffc27a', '#cfe8e2'], random), {
      extra: 0.75,
    });
    for (let j = 0; j < 5; j++) {
      const tall = 0.16 + random() * 0.42;
      solid.box(left + 0.16 + (j * (inside - 0.32)) / 4, 0.06, z + 0.09, 0.13, tall, 0.05, oneOf(CLOTH, random));
    }
    for (const post of [left + 0.02, x + inside / 2 - 0.02]) solid.box(post, 0, z + 0.1, 0.05, 0.92, 0.08, '#4a3b32');
    solid.box(x, 1.02, z + 0.09, inside, 0.24, 0.05, color, { extra: 0.35 }); // the sign
    solid.box(x, 1.1, z + 0.12, inside * 0.6, 0.07, 0.01, '#fff7e4', { extra: 0.7 });
    const stripes = Math.max(4, Math.round(inside / 0.19));
    for (let j = 0; j < stripes; j++)
      solid.box(
        left + (inside * (j + 0.5)) / stripes,
        0.86,
        z + 0.36,
        inside / stripes,
        0.025,
        0.56,
        j % 2 ? '#fff6e6' : color,
        { tilt: 0.42 },
      );
    bulbs.push([x, 0.55, z + 0.5, 1.15]);
  }
}

/** Marigolds and coloured bulbs, strung over the days of a sale. */
function lights({ solid, bulbs, across }: Site, roofs: Roof[], festival: Festival): void {
  const z = -0.35,
    from = Math.max(0, festival.a) * across,
    to = Math.min(1, festival.b) * across;
  if (to - from < 0.15) return;
  const roofAt = (x: number) =>
      Math.max(
        ...roofs.filter((roof) => roof.b * across >= x - 0.05 && roof.a * across <= x + 0.05).map((roof) => roof.y),
        1,
      ),
    count = Math.max(2, Math.ceil((to - from) / 1.9) + 1),
    posts = Array.from({ length: count }, (_, i): [number, number] => {
      const x = from + ((to - from) * i) / (count - 1);
      return [x, roofAt(x) + 1.55];
    });
  for (const [x, top] of posts) solid.rod([x, roofAt(x), z], [x, top + 0.06, z], 0.03, '#6b4a34');
  for (let i = 1; i < count; i++) {
    const [x0, y0] = posts[i - 1]!,
      [x1, y1] = posts[i]!,
      steps = Math.max(4, Math.round((x1 - x0) / 0.19));
    for (const flowers of [false, true]) {
      const drop = flowers ? 0.28 : 0;
      let last: Place = [x0, y0 - drop, z];
      for (let step = 1; step <= steps; step++) {
        const part = step / steps,
          x = x0 + (x1 - x0) * part,
          y = y0 + (y1 - y0) * part - drop - 0.34 * (1 - (2 * part - 1) ** 2);
        solid.rod(last, [x, y, z], 0.008, '#3c2a22');
        last = [x, y, z];
        if (step === steps) continue;
        if (flowers) solid.ball(x, y - 0.06, z, 0.062, step % 2 ? '#ff9a1f' : '#ffc72e', { sides: 7, extra: 0.35 });
        else {
          const color = ['#ffd257', '#ff6f91', '#5fe0c4', '#ff9a3d'][step % 4]!;
          solid.ball(x, y - 0.06, z, 0.05, color, { sides: 7, extra: 2.6 });
          if (step % 2) bulbs.push([x, y - 0.06, -0.25, 0.42]);
        }
      }
    }
  }
}

/** Pavement, kerb, road and lamps. */
function road({ solid, bulbs, across, random }: Site): void {
  const POST = '#3d4a4a';
  solid.box(across / 2, -0.12, 0.4, across + 6, 0.12, 0.8, '#c0b19d');
  solid.box(across / 2, -0.12, 0.83, across + 6, 0.12, 0.06, '#e6dccb');
  solid.box(across / 2, -0.2, 2.6, across + 6, 0.12, 3.5, '#5a5f63');
  for (let x = 0.4; x < across; x += 1.5) solid.box(x, -0.078, 1.68, 0.6, 0.004, 0.05, '#e6dcc4');
  for (let x = 1.4 + random(); x < across; x += 3.6 + random() * 1.4) {
    solid.rod([x, 0, 0.7], [x, 1.7, 0.7], 0.03, POST);
    solid.rod([x, 1.7, 0.7], [x + 0.32, 1.86, 0.7], 0.022, POST);
    solid.ball(x + 0.34, 1.82, 0.7, 0.065, '#ffe2a0', { extra: 2.4 });
    bulbs.push([x + 0.34, 1.82, 0.85, 0.95]);
  }
}
