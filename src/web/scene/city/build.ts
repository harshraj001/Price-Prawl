import { front as dressFront, shops } from './fronts';
import { type Dice, dice, Kit, oneOf, type Place, Signs, Walls } from './kit';
import {
  aerial,
  type Bulb,
  cabin,
  cot,
  dish,
  fishStall,
  hoarding,
  pigeonhole,
  pots,
  solar,
  tank,
  washing,
} from './props';
import { NAMES } from './signs';
import { skyline } from './skyline';
import { BALCONIES, BRICK, DECO, HAVELI, OFFICE, PLAIN, SHUTTERS } from './styles';
import { unfinished } from './unfinished';
import { seenAt } from './view';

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
  signs: Signs;
  /** Green netting, which one can see through. */
  net: Kit;
  bulbs: Bulb[];
  /** Where pigeons like to sit. */
  perches: Place[];
}
export interface Site extends Built {
  random: Dice;
  /** How many units wide the view is. */
  across: number;
  /** The colour of the last house, so the next one gets another. */
  paint: number;
  /** The last house's windows. */
  style: number;
  /** What goes on the next roof, from LIFE. */
  prop: number;
  /** The name of the next shop, from NAMES, and the colour of the last one. */
  shop: number;
  awning: string;
  /** Where one shop ends and the next begins. A lamppost there hides no name. */
  between: number[];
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
      signs: new Signs(),
      net: new Kit(),
      bulbs: [],
      perches: [],
      random,
      across,
      paint: -1,
      style: -1,
      prop: (random() * 9) | 0,
      shop: (random() * NAMES.length) | 0,
      awning: '',
      between: [],
    };
  houses.forEach((wings, i) => house(site, wings, i, street));
  for (const festival of festivals) lights(site, roofs, festival);
  if (street) road(site);
  skyline(site.far, across, wide, random);
  return site;
}

/** Stretches too narrow for a house of their own become its wings, with a stepped roof. A street isn't laid out again when a phone is turned in the middle of a game. */
function share(roofs: Roof[], across: number, random: Dice): Roof[][] {
  const NARROW = 1,
    houses: Roof[][] = [];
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
    if (wings.length && (wings[0]!.gap !== roof.gap || more > NARROW || width + more > enough * 1.35)) finish();
    wings.push(roof);
    width += more;
    if (width >= Math.min(enough, NARROW * 1.5)) finish();
  }
  if (wings.length) houses.push(wings);
  return houses;
}

/** Wall colours. The steps of 5 and 7 between neighbours never land on a similar one. */
const PAINT = [
    '#e0b878',
    '#c4674a',
    '#5f9f98',
    '#e3a08f',
    '#dba63a',
    '#7fa9bb',
    '#efe0c2',
    '#a9543f',
    '#7f9f78',
    '#c98aa0',
    '#f0c98a',
    '#4f8292',
    '#d98a4e',
  ],
  ROOFING = ['#a9866a', '#b7a58c', '#9a6f58', '#8f9890', '#b08f78'],
  WIDE_STYLES = [BALCONIES, BALCONIES, DECO, OFFICE, SHUTTERS, SHUTTERS, HAVELI, BRICK, PLAIN],
  SLIM_STYLES = [BRICK, HAVELI, PLAIN, HAVELI, PLAIN];

export interface House {
  color: string;
  /** Cornices, sills and ledges. */
  trim: string;
  /** Pipes, posts and doors. */
  dark: string;
  roofing: string;
  style: number;
  seed: number;
  /** Where its front wall stands. Houses aren't quite in line. */
  front: number;
  /** How far back it goes. */
  depth: number;
  gap: boolean;
  odd: boolean;
}
/** A part of a house with its own height. `beside` is how high the house is to the left and right of it. */
export interface Wing {
  left: number;
  right: number;
  width: number;
  height: number;
  beside: [left: number, right: number];
}

function house(site: Site, roofs: Roof[], index: number, street: boolean): void {
  const { random, across } = site,
    from = roofs[0]!.a * across,
    width = roofs.at(-1)!.b * across - from,
    styles = width < 1.75 || roofs.length > 1 ? SLIM_STYLES : WIDE_STYLES;
  site.paint =
    site.paint < 0 ? (random() * PAINT.length) | 0 : (site.paint + oneOf([5, 6, 7, 8], random)) % PAINT.length;
  let style = oneOf(styles, random);
  if (style === site.style) style = styles[(styles.indexOf(style) + 2) % styles.length]!;
  site.style = style;
  const it: House = {
    color: PAINT[site.paint]!,
    trim: oneOf(['#f1e4cb', '#e9d5b3', '#d9c4a4', '#efe9dc'], random),
    dark: oneOf(['#6a4a38', '#4f5a56', '#5c4a44', '#47606a'], random),
    roofing: oneOf(ROOFING, random),
    style,
    seed: ((random() * 10) | 0) + index + 0.37,
    front: -random() * 0.2,
    depth: Math.max(1.9, Math.min(2.9, 1.3 + width * 0.5)), // a narrow house isn't a deep one
    gap: !!roofs[0]!.gap,
    odd: index % 2 === 1,
  };
  roofs.forEach((roof, i) => {
    const left = roof.a * across,
      right = roof.b * across,
      wide = right - left,
      wing: Wing = { left, right, width: wide, height: roof.y, beside: [roofs[i - 1]?.y ?? 0, roofs[i + 1]?.y ?? 0] };
    if (wide < 0.004) return;
    if (it.gap && wide > 0.5) {
      site.between.push((left + right) / 2, right);
      return unfinished(site, it.front, wing, it.depth);
    }
    shell(site, it, wing);
    if (it.gap) return;
    dressFront(site, it, wing);
    if (roof.low) fishStall(site.solid, (left + right) / 2, roof.y, it.front - it.depth * 0.6);
    else if (wide > 0.85) onTheRoof(site, it, wing);
  });
  if (street && !it.gap && width > 1) shops(site, it, from, width);
}

/** Walls, a flat roof and the low wall around it. */
function shell({ walls, solid }: Site, it: House, { left, right, width, height, beside }: Wing): void {
  const { front, depth, gap, style, seed, trim } = it,
    middle = (left + right) / 2,
    color = gap ? '#b9b4a9' : it.color,
    lip = beside.map((next) => (next < height ? 0.05 : 0)) as [number, number],
    wall = '#a8937c';
  walls.face([left, 0, front], [1, 0, 0], width, height, [0, 0, 1], color, gap ? PLAIN : style, seed);
  for (const [x, z, way, next] of [
    [left, front - depth, 1, beside[0]],
    [right, front, -1, beside[1]],
  ] as const)
    if (next < height)
      walls.face([x, next, z], [0, 0, way], depth, height - next, [-way, 0, 0], color, PLAIN, seed + 2 + way, height);

  solid.box(middle, height - 0.02, front - depth / 2, width, 0.03, depth, it.roofing, { skip: 'u' });
  // The low wall round the roof, with a paler top
  solid.box(middle, height, front - depth + 0.06, width, 0.26, 0.1, wall);
  solid.box(middle, height + 0.26, front - depth + 0.06, width + 0.04, 0.04, 0.15, trim);
  for (const [i, x] of [left + 0.05, right - 0.05].entries()) {
    if (!lip[i]) continue;
    solid.box(x, height, front - depth / 2 - 0.2, 0.1, 0.16, depth - 0.5, wall);
    solid.box(x, height + 0.16, front - depth / 2 - 0.2, 0.14, 0.035, depth - 0.5, trim);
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
  ({ site, x, y, z }) => tank(site.solid, x, y, z - 0.25, 1),
  ({ site, x, y, z, width }) =>
    width > 2.2
      ? washing(site.solid, x, y, z - 0.1, Math.min(2.3, width * 0.6), site.random)
      : dish(site.solid, x, y, z + 0.1, 1.1),
  ({ site, it, x, y, z, width }) =>
    cabin(site.solid, x, y, z - 0.35, Math.min(1.2, width * 0.55), it.color, site.random, site.bulbs),
  ({ site, x, y, z, width }) =>
    pots(site.solid, x - 0.4, y, z + 0.15, Math.min(4, Math.floor(width / 0.5)), site.random),
  ({ site, x, y, z, width }) =>
    width > 1.7
      ? hoarding(site.solid, x, y, z - 0.2, Math.min(1.8, width * 0.7), site.random, site.bulbs)
      : aerial(site.solid, x, y, z),
  ({ site, x, y, z }) => solar(site.solid, x - 0.3, y, z - 0.1),
  ({ site, x, y, z, width }) => {
    if (width < 1.6) return tank(site.solid, x, y, z - 0.2, 0.85);
    tank(site.solid, x - 0.4, y, z - 0.3, 0.85);
    tank(site.solid, x + 0.4, y, z - 0.2, 0.85);
  },
  ({ site, x, y, z, width }) => (width > 1.5 ? cot(site.solid, x, y, z, site.random) : dish(site.solid, x, y, z, 0.9)),
  ({ site, it, x, y, z }) => {
    pigeonhole(site.solid, x, y, z - 0.1);
    site.perches.push([x + 0.5, y, it.front - 0.75]);
  },
];
function onTheRoof(site: Site, it: House, { left, right, width: all, height: y }: Wing): void {
  const { random } = site,
    width = right > site.across - 0.01 ? all - 1.9 : all; // the cat waits at the end of the street
  if (width < 0.7) return;
  const things = Math.max(1, Math.min(4, Math.floor(width / 1.6)));
  for (let i = 0; i < things; i++) {
    const x = left + (width * (i + 0.5)) / things + (random() - 0.5) * 0.15;
    LIFE[site.prop++ % LIFE.length]!({
      site,
      it,
      x,
      y,
      z: it.front - it.depth * 0.52,
      width: width / Math.min(things, 2),
    });
  }
  if (random() < 0.35) aerial(site.solid, left + 0.25 + random() * (width - 0.5), y, it.front - it.depth + 0.3);
  if (random() < 0.4) site.perches.push([left + 0.3 + random() * (width - 0.6), y, it.front - 0.12]);
}

/** Marigolds and coloured bulbs, strung over the days of a sale. */
function lights({ solid, bulbs, across }: Site, roofs: Roof[], festival: Festival): void {
  const z = -0.35,
    middle = ((festival.a + festival.b) / 2) * across,
    half = Math.max(0.65, ((festival.b - festival.a) / 2) * across), // a sale of three days still gets a string of lights
    from = Math.max(0.1, middle - half),
    to = Math.min(across - 0.1, middle + half);
  const under = (x: number) => roofs.filter((roof) => roof.b * across >= x - 0.05 && roof.a * across <= x + 0.05),
    roofAt = (x: number) => Math.max(...under(x).map((roof) => roof.y), 1),
    count = Math.max(2, Math.ceil((to - from) / 1.9) + 1),
    posts = Array.from({ length: count }, (_, i): [number, number] => {
      const x = from + ((to - from) * i) / (count - 1);
      return [x, roofAt(x) + 1.55];
    }),
    // Not over the fish, and not steeply down a wall
    strung = posts.map(
      ([x, y], i) =>
        i > 0 && Math.abs(y - posts[i - 1]![1]) < 1.1 && !under((x + posts[i - 1]![0]) / 2).some((roof) => roof.low),
    );
  posts.forEach(([x, top], i) => {
    if (strung[i] || strung[i + 1]) solid.rod([x, roofAt(x), z], [x, top + 0.06, z], 0.03, '#6b4a34');
  });
  for (let i = 1; i < count; i++) {
    if (!strung[i]) continue;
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
function road({ solid, bulbs, across, random, between }: Site): void {
  const POST = '#3d4a4a';
  solid.box(across / 2, -0.12, 0.4, across + 6, 0.12, 0.8, '#c0b19d');
  solid.box(across / 2, -0.12, 0.83, across + 6, 0.12, 0.06, '#e6dccb');
  solid.box(across / 2, -0.2, 2.6, across + 6, 0.12, 3.5, '#5a5f63');
  for (let x = 0.4; x < across; x += 1.5) solid.box(x, -0.078, 1.68, 0.6, 0.004, 0.05, '#e6dcc4');
  const places = between.map((x) => seenAt(x, 1, 0.7, across)[0]);
  let last = -2.5;
  while (last < across) {
    const x = places.find((place) => place > last + 3.2 && place < last + 6.5) ?? last + 3.6 + random() * 1.4;
    solid.rod([x, 0, 0.7], [x, 1.86, 0.7], 0.03, POST);
    solid.box(x, 0, 0.7, 0.12, 0.16, 0.12, POST);
    solid.rod([x, 1.7, 0.7], [x + 0.32, 1.86, 0.7], 0.022, POST);
    solid.ball(x + 0.34, 1.82, 0.7, 0.065, '#ffe2a0', { extra: 2.4 });
    bulbs.push([x + 0.34, 1.82, 0.85, 0.95]);
    // cables sag from post to post
    for (const sag of [0.12, 0.2]) {
      let before: Place = [last, 1.84, 0.7];
      for (let i = 1; i <= 8; i++) {
        const part = i / 8,
          next: Place = [last + (x - last) * part, 1.84 - sag * (1 - (2 * part - 1) ** 2), 0.7];
        solid.rod(before, next, 0.006, '#3a3532');
        before = next;
      }
    }
    last = x;
  }
}
