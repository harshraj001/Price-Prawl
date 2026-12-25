import type { House, Site, Wing } from './build';
import { type Dice, type Kit, oneOf, points } from './kit';
import { balcony, CLOTH, cooler, pots } from './props';
import { NAMES, type Name, partOf } from './signs';
import { BALCONIES, BASE, BRICK, DECO, gridOf, HAVELI, OFFICE, SHUTTERS, SIDE, STYLES, TOP } from './styles';

const IRON = '#4b4540';

/** Everything on a front wall that catches the light. The shader paints the windows themselves. */
export function front({ solid, random }: Site, it: House, wing: Wing): void {
  const { style, front: z, trim } = it,
    { left, right, width, height } = wing,
    middle = (left + right) / 2,
    { columns, storeys, size } = gridOf(style, width, height),
    [most, halfHigh] = STYLES[style]!.half,
    halfWide = Math.min(most, size[0] * 0.42),
    grand = style === DECO || style === HAVELI || style === BRICK;

  // The cornice: a slab on a row of small brackets
  solid.box(middle, height - 0.1, z + 0.07, width + 0.06, 0.1, 0.2, trim);
  solid.box(middle, height - 0.17, z + 0.04, width, 0.07, 0.12, trim);
  if (grand && width > 1) {
    const teeth = Math.round(width / 0.17);
    for (let i = 0; i < teeth; i++)
      solid.box(left + (width * (i + 0.5)) / teeth, height - 0.25, z + 0.04, 0.065, 0.08, 0.1, trim, { skip: 'bt' });
  }
  if (width < 0.55) return;
  for (const x of [left + 0.045, right - 0.045])
    if (!grand) solid.box(x, 0, z + 0.015, 0.09, height - 0.17, 0.05, trim, { skip: 'btu' }); // edges

  const gallery = style === BALCONIES && it.odd && width > 1.5;
  let coolers = 0;
  for (let row = 0; row < storeys; row++) {
    const y = height - TOP - (row + 0.5) * size[1];
    if (gallery && row < storeys) corridor(solid, left, y - halfHigh - 0.09, z, width, random);
    for (let column = 0; column < columns; column++) {
      const x = left + SIDE + (column + 0.5) * size[0],
        chance = random(),
        under = y - halfHigh;
      if (style !== OFFICE) solid.box(x, under - 0.05, z + 0.04, halfWide * 2 + 0.12, 0.04, 0.1, trim, { skip: 'b' });
      if (gallery) continue;
      if (style === BALCONIES && (column + row) % 2 === (it.seed & 1)) {
        balcony(solid, x, under - 0.09, z, chance, random);
        continue;
      }
      if (style === HAVELI && column === columns >> 1 && row % 2 === 0) {
        bay(solid, x, under, z, halfHigh * 2, it);
        continue;
      }
      if (style === SHUTTERS || style === DECO)
        solid.box(x, y + halfHigh + 0.05, z + 0.03, halfWide * 2 + 0.16, 0.045, 0.08, trim, { skip: 'b' });
      if (chance < 0.12 && coolers++ < 3) cooler(solid, x - 0.12, under + 0.36, z);
      else if (chance < 0.26 && style !== BRICK && style !== HAVELI && style !== OFFICE)
        shade(solid, x, y + halfHigh + 0.07, z, halfWide * 2 + 0.2, oneOf(CLOTH, random));
      else if (chance > 0.86 && style !== OFFICE) pots(solid, x - 0.12, under - 0.01, z + 0.07, 2, random, 0.62);
    }
  }
  if (style === OFFICE)
    for (let row = 0; row <= storeys; row++)
      solid.box(middle, height - TOP - row * size[1] - 0.03, z + 0.03, width - 0.12, 0.06, 0.1, trim, { skip: 'b' });

  // A pipe from the roof down to the shops
  const pipe = it.odd ? left + 0.13 : right - 0.13;
  solid.rod([pipe, BASE - 0.1, z + 0.07], [pipe, height - 0.16, z + 0.07], 0.022, it.dark);
  for (let y = BASE + 0.3; y < height - 0.4; y += 0.85) solid.box(pipe, y, z + 0.06, 0.075, 0.03, 0.06, it.dark);
}
/** A gallery along the whole storey, like in the old tenements of Mumbai. */
function corridor(kit: Kit, left: number, y: number, z: number, width: number, random: Dice): void {
  const middle = left + width / 2,
    posts = Math.round(width / 0.8);
  kit.box(middle, y, z + 0.16, width - 0.04, 0.06, 0.34, '#d9c7a8');
  kit.box(middle, y + 0.29, z + 0.31, width - 0.06, 0.03, 0.03, IRON);
  for (let x = left + 0.08; x < left + width - 0.05; x += 0.105)
    kit.box(x, y + 0.06, z + 0.31, 0.014, 0.24, 0.014, IRON, { skip: 'btu' });
  for (let i = 0; i <= posts; i++) {
    const x = left + 0.06 + ((width - 0.12) * i) / posts;
    kit.box(x, y + 0.05, z + 0.3, 0.045, 0.74, 0.045, '#8a5a3c', { skip: 'btu' });
  }
  const at = left + 0.2 + random() * (width - 0.8),
    towel = points('0,0 0.26,0 0.26,-0.27 0,-0.27');
  if (random() < 0.7) kit.sheet(towel, at, y + 0.33, z + 0.34, oneOf(CLOTH, random), -0.3);
  if (random() < 0.6) pots(kit, left + 0.25 + random() * (width - 0.7), y + 0.06, z + 0.2, 2, random, 0.7);
}
/** A small covered window that sticks out, with a roof of its own. */
function bay(kit: Kit, x: number, y: number, z: number, high: number, { trim, dark }: House): void {
  kit.box(x, y - 0.06, z + 0.13, 0.58, 0.07, 0.3, trim);
  kit.box(x, y - 0.12, z + 0.09, 0.4, 0.06, 0.2, dark);
  kit.box(x, y + 0.01, z + 0.25, 0.54, 0.17, 0.03, trim);
  for (const side of [-1, 1]) {
    kit.box(x + side * 0.25, y, z + 0.24, 0.045, high + 0.02, 0.045, trim, { skip: 'btu' });
    kit.box(x + side * 0.25, y + 0.01, z + 0.12, 0.03, 0.17, 0.24, trim, { skip: 'u' });
  }
  kit.box(x, y + high, z + 0.15, 0.66, 0.05, 0.36, dark);
  kit.spin(x, y + high + 0.05, z + 0.12, points('0.24,0 0.22,0.08 0.13,0.15 0.03,0.18 0.015,0.27 0,0.27'), trim, {
    sides: 10,
  });
}
/** A little cloth or tin roof over a window. */
function shade(kit: Kit, x: number, y: number, z: number, width: number, color: string): void {
  kit.box(x, y - 0.02, z + 0.12, width, 0.025, 0.28, color, { tilt: 0.5 });
}

/** What each shop puts in its window. */
const GOODS: Record<Name, (shop: Shop) => void> = {
  CHAI: jars,
  PAAN: jars,
  KIRANA: sacks,
  SPICES: sacks,
  SAREES: cloths,
  TAILOR: cloths,
  BOOKS: books,
  TOYS: boxes,
  SHOES: boxes,
  CHEMIST: boxes,
  MOBILE: screens,
  RADIO: screens,
  SWEETS: trays,
  BAKERY: trays,
  FRUIT: crates,
  JUICE: crates,
};
interface Shop {
  kit: Kit;
  x: number;
  z: number;
  /** How wide it is inside. */
  width: number;
  random: Dice;
}
const across = (width: number, each: number, put: (dx: number, i: number) => void) => {
  const count = Math.max(1, Math.floor(width / each));
  for (let i = 0; i < count; i++) put(((i + 0.5) / count - 0.5) * width, i);
};
const SHELF = '#7d5638',
  BRIGHT = ['#e2543f', '#f2b134', '#3d9a8b', '#4f77c9', '#f4ead6', '#c94f7c'];
function shelf({ kit, x, z, width }: Shop, y: number): void {
  kit.box(x, y, z + 0.03, width - 0.06, 0.025, 0.07, SHELF);
}
function counter({ kit, x, z, width }: Shop, color: string): void {
  kit.box(x, 0, z + 0.13, width - 0.1, 0.27, 0.14, color);
  kit.box(x, 0.27, z + 0.14, width - 0.04, 0.03, 0.2, '#e8d9bd');
}
function jars(shop: Shop): void {
  const { kit, x, z, width, random } = shop;
  counter(shop, '#2f7f78');
  across(width - 0.16, 0.13, (dx) =>
    kit.box(x + dx, 0.3, z + 0.16, 0.075, 0.09 + random() * 0.06, 0.07, oneOf(BRIGHT, random), { extra: 0.15 }),
  );
  shelf(shop, 0.58);
  across(width - 0.1, 0.1, (dx) => kit.box(x + dx, 0.605, z + 0.04, 0.06, 0.12, 0.05, oneOf(BRIGHT, random)));
}
function sacks(shop: Shop): void {
  const { kit, x, z, width, random } = shop;
  across(width - 0.06, 0.24, (dx, i) => {
    kit.spin(x + dx, 0, z + 0.2, points('0.095,0 0.11,0.1 0.1,0.2 0.085,0.22'), '#cdb48b', { sides: 8 });
    kit.ball(x + dx, 0.2, z + 0.2, 0.085, ['#d9622b', '#e8b53a', '#8c3b24', '#f0e6cf', '#6d8a3c'][i % 5]!, {
      sides: 8,
      tall: 0.6,
    });
  });
  for (const y of [0.42, 0.64]) {
    shelf(shop, y);
    across(width - 0.1, 0.12, (dx) =>
      kit.box(x + dx, y + 0.025, z + 0.04, 0.085, 0.1 + random() * 0.05, 0.05, oneOf(BRIGHT, random)),
    );
  }
}
function cloths({ kit, x, z, width, random }: Shop): void {
  across(width - 0.08, 0.15, (dx, i) => {
    const color = CLOTH[(i * 3 + ((random() * 3) | 0)) % CLOTH.length]!;
    kit.box(x + dx, 0.14, z + 0.04, 0.115, 0.68, 0.04, color);
    kit.box(x + dx, 0.18, z + 0.062, 0.115, 0.05, 0.01, '#f2c14e');
  });
  kit.box(x, 0, z + 0.12, width - 0.1, 0.13, 0.16, SHELF);
}
function books(shop: Shop): void {
  const { kit, x, z, width, random } = shop;
  for (const y of [0.08, 0.34, 0.6]) {
    shelf(shop, y - 0.02);
    across(width - 0.1, 0.052, (dx) =>
      kit.box(x + dx, y, z + 0.035, 0.04, 0.13 + random() * 0.07, 0.05, oneOf(BRIGHT, random), { skip: 'bu' }),
    );
  }
}
function boxes(shop: Shop): void {
  const { kit, x, z, width, random } = shop;
  for (const y of [0.08, 0.34, 0.6]) {
    shelf(shop, y - 0.02);
    across(width - 0.1, 0.17, (dx) =>
      kit.box(x + dx, y, z + 0.04, 0.13, 0.08 + random() * 0.09, 0.06, oneOf(BRIGHT, random)),
    );
  }
}
function screens(shop: Shop): void {
  const { kit, x, z, width } = shop;
  counter(shop, '#35507a');
  for (const y of [0.38, 0.6])
    across(width - 0.12, 0.15, (dx, i) => {
      kit.box(x + dx, y, z + 0.03, 0.1, 0.16, 0.02, '#22262e');
      kit.box(x + dx, y + 0.015, z + 0.042, 0.08, 0.13, 0.004, ['#7fd8e8', '#f7a8c0', '#ffe08a'][i % 3]!, {
        extra: 0.7,
      });
    });
}
function trays(shop: Shop): void {
  const { kit, x, z, width } = shop;
  counter(shop, '#b8433a');
  for (const y of [0.3, 0.48, 0.66]) {
    if (y > 0.3) shelf(shop, y - 0.025);
    across(width - 0.1, 0.2, (dx, i) => {
      const color = ['#f0a93a', '#f6e7c8', '#c9682f', '#e98fa0'][(i + ((y * 10) | 0)) % 4]!;
      kit.box(x + dx, y, z + 0.06, 0.17, 0.02, 0.1, '#cfd6d6');
      kit.box(x + dx, y + 0.02, z + 0.06, 0.13, 0.055, 0.07, color);
    });
  }
}
function crates({ kit, x, z, width }: Shop): void {
  across(width - 0.02, 0.32, (dx, i) => {
    const color = ['#f08a24', '#d8402f', '#8fb43a', '#f3c93c'][i % 4]!;
    kit.box(x + dx, 0.05, z + 0.24, 0.28, 0.13, 0.22, '#a9743f', { tilt: -0.25 });
    for (let j = 0; j < 6; j++)
      kit.ball(x + dx - 0.085 + (j % 3) * 0.085, 0.2 + (j > 2 ? 0.05 : 0), z + 0.29 - (j > 2 ? 0.09 : 0), 0.05, color, {
        sides: 7,
      });
  });
  across(width - 0.1, 0.16, (dx, i) =>
    kit.ball(x + dx, 0.68 - (i % 2) * 0.09, z + 0.06, 0.055, i % 3 ? '#f3c93c' : '#8fb43a', { sides: 7 }),
  );
}

const AWNINGS = ['#c4155a', '#00796f', '#e08a1a', '#3a63bd', '#7a4bb0', '#b9402f'],
  LIGHTS = ['#ffcf8a', '#ffe0ae', '#ffc27a', '#dff0e6'];
/** A row of small shops with something in each window, and the door to the stairs between them. */
export function shops(site: Site, it: House, from: number, width: number): void {
  const { solid, bulbs, signs, random } = site,
    door = width > 2.1 ? 0.52 : 0,
    count = Math.max(1, Math.round((width - door) / 1.45)),
    each = (width - door) / count,
    entry = door ? (it.odd ? count >> 1 : random() < 0.5 ? 0 : count) : -1,
    z = it.front + 0.05;
  solid.box(from + width / 2, 1.4, z + 0.02, width + 0.02, 0.09, 0.16, it.trim); // the ledge over the shops
  let left = from;
  for (let i = 0; i <= count; i++) {
    if (i === entry) {
      doorway(site, it, left + door / 2, z);
      left += door;
    }
    if (i === count) break;
    site.between.push(left);
    const x = left + each / 2,
      inside = each - 0.16,
      name = NAMES[site.shop++ % NAMES.length]!;
    let color = oneOf(AWNINGS, random);
    if (color === site.awning) color = AWNINGS[(AWNINGS.indexOf(color) + 2) % AWNINGS.length]!;
    site.awning = color;
    left += each;
    solid.box(x, 0, z - 0.02, each, 1.4, 0.06, '#4d3e35', { skip: 'btu' });
    solid.box(x, 0.02, z + 0.012, inside, 0.9, 0.01, oneOf(LIGHTS, random), { extra: 0.6, skip: 'btu' });
    GOODS[name]({ kit: solid, x, z, width: inside, random });
    for (const side of [-1, 1])
      solid.box(x + side * (each / 2 - 0.04), 0, z + 0.06, 0.08, 1.02, 0.12, it.dark, { skip: 'btu' });
    // the sign
    const high = 0.32,
      dark = random() < 0.55;
    solid.box(x, 1.05, z + 0.08, each - 0.06, high + 0.04, 0.08, IRON);
    signs.put([x, 1.07 + high / 2, z + 0.124], each - 0.1, high, color, color, [0.499, 0, 0.4995, 0.001], 0.25);
    signs.put(
      [x, 1.07 + high / 2, z + 0.126],
      Math.min(each - 0.12, high * 3.9),
      high,
      dark ? '#fff4d8' : color,
      dark ? color : '#fff1d2',
      partOf(name),
      random() < 0.6 ? 0.5 : 0.16,
    );
    // the awning, with a scalloped edge
    const stripes = Math.max(5, Math.round(inside / 0.16)),
      stripe = (each - 0.08) / stripes;
    for (let j = 0; j < stripes; j++) {
      const at = x - (each - 0.08) / 2 + stripe * (j + 0.5),
        paint = j % 2 ? '#fff3df' : color;
      solid.box(at, 0.9, z + 0.33, stripe, 0.02, 0.5, paint, { tilt: 0.46, skip: 'b' });
      solid.sheet(scallop(stripe), at, 0.8, z + 0.555, paint, -0.05);
    }
    bulbs.push([x, 0.5, z + 0.5, 1.15]);
  }
}
const scallop = (width: number): [number, number][] =>
  points('-0.5,0 -0.5,-0.05 -0.28,-0.1 0,-0.115 0.28,-0.1 0.5,-0.05 0.5,0').map(([x, y]) => [x * width, y]);
function doorway({ solid, bulbs, random }: Site, it: House, x: number, z: number): void {
  const wood = oneOf(['#2f6f68', '#8c3b2c', '#2d5a86', '#6b7a32'], random);
  solid.box(x, 0, z - 0.02, 0.52, 1.4, 0.06, it.color, { skip: 'btu' });
  solid.box(x, 0, z + 0.02, 0.4, 1.12, 0.06, it.trim, { skip: 'bu' });
  solid.box(x, 0.06, z + 0.055, 0.29, 0.78, 0.02, wood, { skip: 'bu' });
  solid.box(x, 0.06, z + 0.07, 0.012, 0.78, 0.01, it.dark);
  for (const [dx, y] of points('-0.075,0.14 0.075,0.14 -0.075,0.48 0.075,0.48'))
    solid.box(x + dx, y, z + 0.066, 0.09, 0.27, 0.008, it.dark, { skip: 'btu' });
  solid.box(x, 0.88, z + 0.055, 0.29, 0.16, 0.02, '#ffd58c', { extra: 0.8, skip: 'btu' }); // light over the door
  solid.box(x, 0, z + 0.12, 0.44, 0.06, 0.2, '#bfae98');
  solid.box(x, 1.14, z + 0.12, 0.5, 0.04, 0.24, it.trim);
  bulbs.push([x, 0.96, z + 0.25, 0.7]);
}
