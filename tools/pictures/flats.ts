/**
 * Draws the apartment house of the product page: its roof, three floors of wall that repeat, the shops at the ground,
 * and a sheet with every kind of window. Made from the same bricks and light as the street, but lit from everywhere,
 * a little at a time, so corners get the soft shadows a live scene has no time for.
 */
import {
  AmbientLight,
  type BufferGeometry,
  Color,
  CustomBlending,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  FloatType,
  HemisphereLight,
  type Material,
  Mesh,
  MeshLambertMaterial,
  NeutralToneMapping,
  NoBlending,
  OneFactor,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  PointLight,
  Scene,
  ShaderMaterial,
  Shape,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { type Dice, dice, Kit, oneOf, points } from '../../src/web/scene/city/kit';
import { type Sky, SKIES } from '../../src/web/scene/city/moods';
import {
  aerial,
  type Bulb,
  cabin,
  CLOTH,
  cot,
  dish,
  pigeonhole,
  pots,
  solar,
  tank,
  washing,
} from '../../src/web/scene/city/props';
import { after, glowMaterial, NOISE, plainGlow, shared, solidMaterial } from '../../src/web/scene/city/shaders';

/** Sizes in the street's own units. src/web/pages/product/Days.tsx and its styles count on them. */
const WIDE = 11.2,
  EDGE = 0.4,
  CELL = 0.52,
  FLOOR = 0.78,
  COLUMNS = 20,
  /** Floors that differ before they repeat. */
  REPEAT = 3,
  ROOF = 2.3,
  GROUND = 1.8,
  /** Pixels for one unit. The house is at most 560 pixels wide on the page, so this is sharp at double density. */
  SHARP = 100;
/** How much lower something appears for each unit that it is closer to us. We look down a little, as in the street. */
const LOOK = 0.4;
/** The lowest repeating floor starts here, far above the haze of the street. */
const BASE = 4;

const WALL = '#bf6549',
  TRIM = '#fbf0da',
  STONE = '#ecd9b8';

/** The street's plaster, except that it repeats every three floors. */
function plasterMaterial(): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (program) => {
    program.vertexShader = after(program.vertexShader, 'common', 'varying vec3 vPos;');
    program.vertexShader = after(program.vertexShader, 'begin_vertex', 'vPos = position;');
    program.fragmentShader = after(
      program.fragmentShader,
      'common',
      `varying vec3 vPos;
      ${NOISE}
      const float HIGH = ${(FLOOR * REPEAT).toFixed(3)};
      // noise with \`times\` steps from bottom to top, that ends as it began
      float wear(vec2 p, float across, float times) {
        p = vec2(p.x * across, (p.y - ${BASE.toFixed(1)}) / HIGH * times);
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        float low = mod(i.y, times), high = mod(i.y + 1., times);
        return mix(mix(hash(vec2(i.x, low)), hash(vec2(i.x + 1., low)), f.x),
          mix(hash(vec2(i.x, high)), hash(vec2(i.x + 1., high)), f.x), f.y);
      }`,
    );
    program.fragmentShader = after(
      program.fragmentShader,
      'color_fragment',
      `vec2 at = vec2(vPos.x + vPos.z, vPos.y);
      float broad = wear(at, 1.1, 3.), middle = wear(at + 3., 3.7, 9.), fine = wear(at, 26., 60.), grain = wear(at, 70., 160.);
      vec3 wall = diffuseColor.rgb;
      wall *= .84 + .2 * broad + .12 * middle + .07 * fine + .05 * grain;
      wall = mix(wall, wall * vec3(1.12, 1.16, 1.2) + .02, smoothstep(.55, .9, middle) * .5); // bleached by the sun
      float streak = wear(at, 15., 3.) * wear(at + 7., 34., 6.);
      wall *= 1. - .42 * smoothstep(.34, .75, streak);
      // where the plaster fell off, there are bricks
      float bare = smoothstep(.75, .765, wear(at + 11., 1.7, 6.) * .72 + middle * .16 + fine * .14);
      vec2 grid = vec2(at.x * 9., (at.y - ${BASE.toFixed(1)}) / HIGH * 54.);
      grid.x += .5 * mod(floor(grid.y), 2.);
      vec2 inside = fract(grid);
      float mortar = min(1., step(inside.x, .1) + step(inside.y, .2));
      vec3 brick = mix(vec3(.4, .13, .07) * (.7 + .5 * hash(floor(grid))), vec3(.5, .36, .26), mortar);
      wall = mix(wall, brick, bare);
      diffuseColor.rgb = wall;`,
    );
  };
  return material;
}

type State = 'less' | 'same' | 'more' | 'none';
const STATES: State[] = ['less', 'same', 'more', 'none'],
  KINDS = 4;

interface House {
  wall: Kit;
  /** Everything that catches light like the things in the street. */
  solid: Kit;
  /** What shines or is seen through glass. */
  glass: Kit;
  /** More shapes that aren't in a kit, with their colours. */
  shapes: BufferGeometry[];
  lamps: [x: number, y: number, z: number, color: string, strength: number][];
  bulbs: Bulb[];
  random: Dice;
  night: boolean;
}
const house = (night: boolean): House => ({
  wall: new Kit(),
  solid: new Kit(),
  glass: new Kit(),
  shapes: [],
  lamps: [],
  bulbs: [],
  random: dice(12),
  night,
});

const HALF = 0.15,
  SILL = 0.155,
  HEAD = 0.625;
/** The opening in the wall with its frame, a lintel to keep the rain off and a sill. `y` is the bottom of the floor. */
function opening({ solid }: House, x: number, y: number, trim: string): void {
  for (const side of [-1, 1]) {
    solid.box(x + side * (HALF + 0.018), y + SILL, 0.01, 0.036, HEAD - SILL, 0.05, trim);
    solid.box(x + side * 0.15, y + SILL - 0.075, 0.03, 0.035, 0.045, 0.06, trim);
  }
  solid.box(x, y + HEAD, 0.01, 0.372, 0.036, 0.05, trim);
  solid.box(x, y + HEAD + 0.036, 0.04, 0.405, 0.03, 0.12, trim);
  solid.box(x, y + HEAD + 0.066, 0.05, 0.435, 0.018, 0.15, trim);
  solid.box(x, y + HEAD - 0.012, 0.045, 0.05, 0.06, 0.05, trim);
  solid.box(x, y + SILL - 0.036, 0.04, 0.44, 0.036, 0.15, trim);
  solid.box(x, y + SILL - 0.01, -0.09, HALF * 2, 0.012, 0.18, trim);
}
/** The wooden frame that holds the glass. */
function bars({ solid }: House, x: number, y: number, color: string, across: boolean): void {
  for (const side of [-1, 1]) solid.box(x + side * (HALF - 0.011), y + SILL, -0.06, 0.022, HEAD - SILL, 0.03, color);
  solid.box(x, y + SILL, -0.06, HALF * 2, 0.024, 0.03, color);
  solid.box(x, y + HEAD - 0.022, -0.06, HALF * 2, 0.022, 0.03, color);
  solid.box(x, y + SILL, -0.055, 0.02, HEAD - SILL, 0.03, color);
  if (across) solid.box(x, y + HEAD - 0.16, -0.057, HALF * 2, 0.018, 0.03, color);
}

/** A cheaper day: the light is on, and the curtains are drawn aside. */
function litWindow(at: House, x: number, y: number, kind: number): void {
  const { glass, solid, lamps, bulbs, night } = at,
    bright = night ? 0.85 : 0.6;
  glass.box(x, y + SILL, -0.17, HALF * 2, HEAD - SILL, 0.01, '#ffc400', { extra: bright });
  glass.box(x, y + SILL, -0.163, HALF * 2, 0.13, 0.01, '#ffa800', { extra: bright });
  bulbs.push([x, y + 0.42, -0.15, 0.24]);
  lamps.push([x, y + 0.42, -0.03, '#ffb648', night ? 0.05 : 0.02]);
  const drape = points('0,0 0.1,0 0.085,-0.12 0.04,-0.24 0.05,-0.47 0,-0.47');
  for (const side of [-1, 1]) {
    glass.sheet(
      drape.map(([px, py]) => [px * -side, py]),
      x + side * HALF,
      y + HEAD,
      -0.1,
      '#ff7a1a',
      0.5,
    );
    glass.rod(
      [x + side * (HALF - 0.05), y + HEAD, -0.09],
      [x + side * (HALF - 0.022), y + 0.39, -0.09],
      0.008,
      '#e2560d',
      0.4,
    );
    solid.box(x + side * 0.125, y + 0.385, -0.085, 0.05, 0.02, 0.02, '#fff0c4', { extra: 0.4 });
  }
  if (kind === 0) {
    glass.rod([x, y + HEAD, -0.12], [x, y + 0.53, -0.12], 0.006, '#6b3a10');
    glass.ball(x, y + 0.5, -0.12, 0.042, '#fff3c8', { extra: 2 });
  } else if (kind === 1) {
    plant(at, x + 0.03, y + SILL, 0.02, 0.62);
  } else if (kind === 2) sittingCat(at, x + 0.01, y + SILL, -0.03);
  else {
    glass.box(x - 0.045, y + SILL + 0.02, -0.13, 0.016, 0.14, 0.02, '#8c4a12', { extra: 0.3 });
    glass.sheet(points('-0.06,0 0.06,0 0.035,0.09 -0.035,0.09'), x - 0.045, y + 0.31, -0.12, '#fff0bd', 1.8);
    glass.box(x + 0.055, y + 0.43, -0.158, 0.075, 0.08, 0.01, '#b4470f', { extra: 0.6 });
  }
}
function plant({ solid }: House, x: number, y: number, z: number, size: number): void {
  solid.spin(x, y, z, points('0,0 0.035,0 0.05,0.07 0.056,0.07 0.056,0.085 0,0.085'), '#b5573a', { sides: 10 });
  for (const [dx, dy, r, color] of [
    [0, 0.15, 0.062, '#3f8f55'],
    [0.045, 0.19, 0.04, '#5aa564'],
    [-0.045, 0.18, 0.045, '#2f7a50'],
  ] as const)
    solid.ball(x + dx, y + dy * (size + 0.4), z, r * (size + 0.4), color, { sides: 8 });
}
function sittingCat({ glass }: House, x: number, y: number, z: number): void {
  const FUR = '#2a1512';
  glass.ball(x, y + 0.085, z, 0.062, FUR, { sides: 14, tall: 1.35 });
  glass.ball(x, y + 0.2, z + 0.01, 0.048, FUR, { sides: 14, tall: 0.88 });
  for (const side of [-1, 1]) glass.sheet(points('-0.024,0 0.022,0 0.004,0.05'), x + side * 0.028, y + 0.222, z, FUR);
  glass.rod([x + 0.02, y + 0.014, z + 0.05], [x + 0.1, y + 0.018, z + 0.05], 0.012, FUR);
  glass.rod([x + 0.098, y + 0.018, z + 0.05], [x + 0.116, y + 0.075, z + 0.05], 0.011, FUR);
}

/** About the same price: teal curtains, closed. */
function calmWindow(at: House, x: number, y: number, kind: number): void {
  const { glass, night } = at,
    shine = night ? 0.3 : 0.16,
    [color, dark] = kind === 3 ? ['#5fd0bd', '#2c9a89'] : ['#3dbba6', '#1f8577'],
    low = kind === 1 ? y + 0.3 : y + SILL,
    folds = 10;
  glass.box(x, y + SILL, -0.17, HALF * 2, HEAD - SILL, 0.01, night ? '#0f2b2b' : '#12393a', { extra: 0.2 });
  if (kind === 1) {
    glass.box(x, low, -0.1, HALF * 2, y + HEAD - low, 0.012, color, { extra: shine });
    for (const part of [0.25, 0.5, 0.75])
      glass.box(x, low + (y + HEAD - low) * part, -0.094, HALF * 2, 0.007, 0.01, dark, { extra: shine });
    glass.box(x, low, -0.09, HALF * 2, 0.028, 0.025, '#e9f7ec', { extra: shine });
  } else
    for (let i = 0; i < folds; i++) {
      const fold = x - HALF + (HALF * 2 * (i + 0.5)) / folds;
      glass.rod([fold, low, -0.11], [fold, y + HEAD, -0.11], 0.0175, i % 2 ? color : dark, shine);
    }
  if (kind === 2) glass.box(x, y + 0.2, -0.088, HALF * 2, 0.03, 0.008, '#ffd36b', { extra: shine });
  bars(at, x, y, TRIM, false);
}

/** A dearer day: nobody's home. The glass only shows a little of the sky. */
function darkWindow(at: House, x: number, y: number, kind: number): void {
  const { glass, night } = at,
    sky = night ? '#29475a' : '#5f8fa3',
    pane = night ? '#0a141b' : '#13242d',
    from = [0.02, 0.1, -0.06, 0.06][kind]!,
    wide = [0.06, 0.035, 0.09, 0.05][kind]!;
  glass.box(x, y + SILL, -0.09, HALF * 2, HEAD - SILL, 0.01, pane, { extra: 0.25 });
  glass.box(x, y + HEAD - 0.15, -0.088, HALF * 2, 0.15, 0.01, pane, { extra: 1 });
  const high = HEAD - SILL,
    clip = (px: number): number => Math.max(-HALF, Math.min(HALF, px)),
    lean = 0.17,
    band = (start: number, size: number, color: string): void => {
      // a slanted stripe of light, cut off at the frame
      const steps = 12,
        left: [number, number][] = [],
        right: [number, number][] = [];
      for (let i = 0; i <= steps; i++) {
        const part = i / steps;
        left.push([clip(start - lean / 2 + lean * part), high * part]);
        right.unshift([clip(start + size - lean / 2 + lean * part), high * part]);
      }
      glass.sheet([...left, ...right], x, y + SILL, -0.079, color, 0.35);
    };
  band(from - 0.05, wide, sky);
  if (kind !== 1) band(from + wide - 0.02, 0.018, sky);
  bars(at, x, y, TRIM, true);
}

/** Nobody recorded this day: wooden shutters, or bricks. */
function shutWindow(at: House, x: number, y: number, kind: number): void {
  const { solid, random } = at;
  if (kind === 1) {
    solid.box(x, y + SILL, -0.06, HALF * 2, HEAD - SILL, 0.02, '#c39a80');
    const rows = 9,
      high = (HEAD - SILL) / rows;
    for (let row = 0; row < rows; row++)
      for (let i = -1; i < 3; i++) {
        const left = Math.max(-HALF, -HALF + (i + (row % 2 ? 0.5 : 0)) * 0.12 + 0.006),
          right = Math.min(HALF, -HALF + (i + 1 + (row % 2 ? 0.5 : 0)) * 0.12 - 0.006);
        if (right - left < 0.02) continue;
        const tone = oneOf(['#b2664c', '#a65c44', '#bb7055', '#9d5640'], random);
        solid.box(x + (left + right) / 2, y + SILL + row * high + 0.005, -0.045, right - left, high - 0.01, 0.03, tone);
      }
    return;
  }
  const WOOD = ['#cdb193', '', '#bfae9b', '#c4a384'][kind]!,
    EDGES = ['#b89a7c', '', '#ab9a87', '#ae8d70'][kind]!;
  solid.box(x, y + SILL, -0.09, HALF * 2, HEAD - SILL, 0.01, '#4c3a2d');
  for (const side of [-1, 1]) {
    const middle = x + side * 0.075;
    for (const edge of [-0.063, 0.063])
      solid.box(middle + edge, y + SILL + 0.004, -0.045, 0.02, HEAD - SILL - 0.008, 0.035, EDGES);
    for (const at of [0, 0.225, 0.442]) solid.box(middle, y + SILL + 0.004 + at, -0.045, 0.14, 0.02, 0.035, EDGES);
    for (let i = 0; i < 13; i++) {
      if (i === 6) continue;
      solid.box(middle, y + SILL + 0.026 + i * 0.0325, -0.055, 0.108, 0.03, 0.008, WOOD, { tilt: 0.6 });
    }
  }
  if (kind === 2) solid.box(x, y + 0.36, -0.02, 0.3, 0.035, 0.012, '#9a8068');
}
const WINDOWS: Record<State, (at: House, x: number, y: number, kind: number) => void> = {
  less: litWindow,
  same: calmWindow,
  more: darkWindow,
  none: shutWindow,
};
const across = (column: number): number => EDGE + (column + 0.5) * CELL;

/** One floor of wall with holes for its windows. */
function floor(at: House, y: number): void {
  const { wall } = at,
    deep = 0.2,
    middle = WIDE / 2,
    full = WIDE - 0.2;
  wall.box(middle, y, -deep / 2, full, SILL, deep, WALL);
  wall.box(middle, y + HEAD, -deep / 2, full, FLOOR - HEAD, deep, WALL);
  for (let i = 0; i <= COLUMNS; i++) {
    const left = i ? across(i - 1) + HALF : 0.1,
      right = i < COLUMNS ? across(i) - HALF : WIDE - 0.1;
    wall.box((left + right) / 2, y + SILL, -deep / 2, right - left, HEAD - SILL, deep, WALL);
  }
}
/** A moulded band to stand on, and stones up the corners. */
function dressing(at: House, y: number): void {
  at.solid.box(WIDE / 2, y + 0.012, 0.01, WIDE - 0.16, 0.05, 0.06, STONE);
  at.solid.box(WIDE / 2, y + 0.044, 0.02, WIDE - 0.13, 0.022, 0.1, TRIM);
  corners(at, y + 0.066, FLOOR - 0.054);
}
/** Corner stones, long and short in turn. */
function corners({ solid }: House, y: number, high: number, row = 0): void {
  const each = high / 3;
  for (let i = 0; i < 3; i++)
    for (const side of [0, 1]) {
      const wide = (i + row) % 2 ? 0.2 : 0.27,
        x = side ? WIDE - 0.08 - wide / 2 : 0.08 + wide / 2;
      solid.box(x, y + i * each + 0.008, 0.012, wide, each - 0.016, 0.06, i % 2 ? TRIM : STONE);
    }
}
/** A rain pipe, held by a clamp on each floor. */
function pipe({ solid }: House, from: number, to: number): void {
  const x = WIDE - 0.375;
  solid.rod([x, from, 0.1], [x, to, 0.1], 0.024, '#7d8a84');
  for (let y = from + 0.42; y < to; y += FLOOR) solid.box(x, y, 0.08, 0.07, 0.035, 0.1, '#55635f');
}

function floors(night: boolean): House {
  const at = house(night),
    kinds = [0, 2, 1, 3, 0, 1, 2];
  for (let row = -1; row <= REPEAT; row++) {
    const y = BASE + row * FLOOR,
      same = (row + REPEAT) % REPEAT;
    floor(at, y);
    dressing(at, y);
    for (let i = 0; i < COLUMNS; i++) {
      opening(at, across(i), y, TRIM);
      darkWindow(at, across(i), y, kinds[(i * 3 + same * 2) % 7]!);
    }
  }
  pipe(at, BASE - FLOOR, BASE + (REPEAT + 1) * FLOOR);
  return at;
}

function sheet(night: boolean): House {
  const at = house(night);
  STATES.forEach((state, i) => {
    const y = BASE + (STATES.length - 1 - i) * FLOOR;
    floor(at, y);
    for (let kind = 0; kind < KINDS; kind++) {
      opening(at, across(kind), y, state === 'none' ? '#cba98a' : TRIM);
      WINDOWS[state](at, across(kind), y, kind);
    }
  });
  return at;
}

/** Turns one of three.js's own shapes into something the street's materials can paint. */
function painted(shape: BufferGeometry, hex: string, extra = 0): BufferGeometry {
  const count = shape.getAttribute('position').count,
    { r, g, b } = new Color(hex);
  shape.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
  shape.setAttribute(
    'extra',
    new Float32BufferAttribute(
      Array.from({ length: count }, () => extra),
      1,
    ),
  );
  return shape;
}
/** An arch from `y` up, as thick as `ring`, or filled when that's 0. */
function arch(x: number, y: number, z: number, radius: number, straight: number, ring: number, deep: number) {
  const shape = new Shape();
  shape.moveTo(x - radius, y);
  shape.lineTo(x - radius, y + straight);
  shape.absarc(x, y + straight, radius, Math.PI, 0, true);
  shape.lineTo(x + radius, y);
  if (ring) {
    const inner = radius - ring;
    shape.lineTo(x + inner, y);
    shape.lineTo(x + inner, y + straight);
    shape.absarc(x, y + straight, inner, 0, Math.PI, false);
    shape.lineTo(x - inner, y);
  }
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, z);
}

const TOP = 9;
/** A cornice on brackets, a parapet with the house's fish on it, and everything that people keep on a roof. */
function roof(night: boolean): House {
  const at = house(night),
    { solid, wall, shapes, bulbs, random } = at,
    middle = WIDE / 2,
    full = WIDE - 0.2,
    y = TOP,
    deck = y + 0.36,
    deep = 2;
  wall.box(middle, y - 1, -0.1, full, 1.34, 0.2, WALL);
  solid.box(middle, y + 0.012, 0.01, full + 0.04, 0.05, 0.06, STONE);
  solid.box(middle, y + 0.044, 0.02, full + 0.07, 0.022, 0.1, TRIM);
  for (let i = 0; i <= COLUMNS * 2; i++) {
    const x = EDGE + (i * CELL) / 2;
    solid.box(x, y + 0.13, 0.06, 0.07, 0.1, 0.13, TRIM);
    solid.box(x, y + 0.09, 0.03, 0.055, 0.05, 0.07, STONE);
  }
  solid.box(middle, y + 0.23, 0.05, full + 0.12, 0.035, 0.2, STONE);
  solid.box(middle, y + 0.265, 0.07, full + 0.17, 0.03, 0.26, TRIM);
  solid.box(middle, y + 0.295, 0.08, full + 0.2, 0.025, 0.3, TRIM);
  // the low wall in front, in panels between posts
  wall.box(middle, y + 0.32, -0.07, full, 0.32, 0.12, WALL);
  solid.box(middle, y + 0.63, -0.07, full + 0.05, 0.045, 0.2, TRIM);
  for (let i = 0; i <= 8; i++) {
    if (i === 4) continue;
    const x = 0.24 + (i * (WIDE - 0.48)) / 8;
    solid.box(x, y + 0.32, -0.06, 0.2, 0.36, 0.2, STONE);
    solid.box(x, y + 0.68, -0.06, 0.26, 0.04, 0.26, TRIM);
    if (i % 8 === 0 || i === 3 || i === 5) {
      solid.box(x, y + 0.72, -0.06, 0.12, 0.05, 0.12, STONE);
      solid.ball(x, y + 0.85, -0.06, 0.1, TRIM, { sides: 16 });
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = 0.24 + ((i + 0.5) * (WIDE - 0.48)) / 8;
    if (i === 3 || i === 4) continue;
    for (let j = 0; j < 9; j++)
      solid.spin(
        x - 0.42 + j * 0.105,
        y + 0.36,
        0.005,
        points('0.02,0 0.036,0.05 0.036,0.1 0.018,0.16 0.026,0.22 0.034,0.25'),
        TRIM,
        { sides: 10 },
      );
  }
  // the crest, with a fish
  const crest = new Shape();
  crest.moveTo(middle - 1.05, y + 0.32);
  crest.lineTo(middle - 1.05, y + 0.62);
  crest.quadraticCurveTo(middle - 0.62, y + 0.64, middle - 0.56, y + 0.86);
  crest.absarc(middle, y + 0.8, 0.5, Math.PI * 0.93, Math.PI * 0.07, true);
  crest.quadraticCurveTo(middle + 0.62, y + 0.64, middle + 1.05, y + 0.62);
  crest.lineTo(middle + 1.05, y + 0.32);
  const solidCrest = (size: number, z: number, hex: string) =>
    painted(
      new ExtrudeGeometry(crest, { depth: 0.1, bevelEnabled: false, curveSegments: 24 })
        .translate(-middle, -y - 0.32, 0)
        .scale(size, size, 1)
        .translate(middle, y + 0.32, z),
      hex,
    );
  shapes.push(solidCrest(1, -0.1, TRIM), solidCrest(0.88, -0.05, WALL));
  const round = (radius: number, z: number, hex: string) => painted(arch(middle, y + 0.76, z, radius, 0, 0, 0.03), hex);
  for (const [radius, z, hex] of [
    [0.33, 0.05, TRIM],
    [0.28, 0.06, '#1f7f73'],
  ] as const) {
    shapes.push(
      round(radius, z, hex),
      round(radius, z, hex)
        .translate(-middle, -y - 0.76, 0)
        .rotateZ(Math.PI)
        .translate(middle, y + 0.76, 0),
    );
  }
  solid.sheet(
    points('-0.2,0 -0.08,0.085 0.05,0.095 0.16,0 0.05,-0.095 -0.08,-0.085'),
    middle - 0.03,
    y + 0.76,
    0.1,
    '#ffc23a',
    0.25,
  );
  solid.sheet(points('0,0 0.11,0.09 0.08,0 0.11,-0.09'), middle + 0.1, y + 0.76, 0.1, '#ffb01f', 0.25);
  solid.ball(middle - 0.14, y + 0.785, 0.11, 0.014, '#2a1512');

  solid.box(middle, deck - 0.02, -deep / 2, full, 0.03, deep, '#a9866a', { skip: 'u' });
  solid.box(middle, deck, -deep + 0.05, full, 0.24, 0.1, '#b98f6d');
  solid.box(middle, deck + 0.24, -deep + 0.05, full + 0.04, 0.03, 0.14, STONE);
  for (const x of [0.15, WIDE - 0.15]) solid.box(x, deck, -deep / 2 - 0.05, 0.1, 0.2, deep - 0.1, '#b98f6d');

  tank(solid, 0.95, deck, -1.25, 0.95);
  tank(solid, 1.75, deck, -1.45, 0.95);
  washing(solid, 3.35, deck, -0.95, 1.9, random);
  pots(solid, 2.5, deck, -0.42, 4, random);
  solar(solid, 4.75, deck, -1.3);
  aerial(solid, 5.95, deck, -1.45);
  dish(solid, 6.35, deck, -1.05, 1.05);
  cabin(solid, 7.55, deck, -1.3, 1.35, '#d98d5f', random, bulbs);
  at.lamps.push([7.85, deck + 0.72, -0.55, '#ffb765', night ? 0.2 : 0.03]);
  pigeonhole(solid, 9.1, deck, -1.45);
  cot(solid, 9.05, deck, -0.6, random);
  pots(solid, 8.35, deck, -0.4, 2, random);
  tank(solid, 10.15, deck, -1.3, 1);
  pipe(at, y - 1, y + 0.2);
  return at;
}

type Shop = (at: House, x: number, half: number) => void;
const INSIDE = 0.4,
  STEP = 0.07;
const shelf = ({ solid }: House, x: number, y: number, half: number) =>
  solid.box(x, y, -INSIDE + 0.09, half * 2 - 0.04, 0.022, 0.16, '#8a5a35');
const fruit: Shop = (at, x, half) => {
  const { solid, random } = at,
    each = (half * 2) / 5;
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < 5; i++) {
      const color = [
          ['#ff8a1f', '#e23b2e', '#ffc72e', '#7fb63c', '#c93a5b'],
          ['#ffd257', '#5aa03a', '#ff9d3c', '#d8342b', '#8a4fa8'],
        ][row]![i]!,
        cx = x - half + each * (i + 0.5),
        cy = STEP + 0.08 + row * 0.15,
        cz = 0.16 - row * 0.2;
      solid.box(cx, cy - 0.08, cz, each - 0.03, 0.1, 0.2, '#a8713f');
      for (let j = 0; j < 11; j++)
        solid.ball(
          cx + (((j % 4) - 1.5) / 4) * (each - 0.08) + (random() - 0.5) * 0.02,
          cy + 0.035 + (j > 7 ? 0.05 : 0),
          cz + 0.06 - ((j / 4) | 0) * 0.06,
          0.036,
          color,
          { sides: 8 },
        );
    }
  shelf(at, x, 0.52, half);
  for (let i = 0; i < 7; i++)
    solid.ball(x - half + 0.12 + (i * (half * 2 - 0.24)) / 6, 0.6, -INSIDE + 0.1, 0.055, i % 2 ? '#6d9c3a' : '#e8a33a');
};
const cloth: Shop = (at, x, half) => {
  const { solid, random } = at;
  for (const y of [0.1, 0.33, 0.56]) {
    shelf(at, x, y, half);
    for (let i = 0; i < 6; i++) {
      const cx = x - half + 0.14 + (i * (half * 2 - 0.28)) / 5;
      for (let j = 0; j < 4; j++)
        solid.box(cx, y + 0.022 + j * 0.048, -INSIDE + 0.1, 0.27, 0.044, 0.15, oneOf(CLOTH, random));
    }
  }
  const sari = points('0,0 0.24,0 0.22,-0.3 0.25,-0.62 0.01,-0.62 0.03,-0.3');
  for (const [dx, color, hem] of [
    [-half + 0.02, '#d3145c', '#ffc530'],
    [half - 0.27, '#2bb3a0', '#fff0c4'],
  ] as const) {
    solid.sheet(sari, x + dx, 0.86, 0.03, color);
    solid.box(x + dx + 0.13, 0.25, 0.036, 0.23, 0.05, 0.006, hem);
    solid.box(x + dx + 0.13, 0.33, 0.036, 0.22, 0.014, 0.006, hem);
  }
};
const grocer: Shop = (at, x, half) => {
  const { solid, random } = at;
  for (const y of [0.34, 0.58]) {
    shelf(at, x, y, half);
    for (let i = 0; i < 9; i++) {
      const cx = x - half + 0.1 + (i * (half * 2 - 0.2)) / 8,
        color = oneOf(['#e0532f', '#ffc530', '#7fb63c', '#f3e6c8', '#c4155a', '#5b7fe0'], random);
      solid.spin(cx, y + 0.022, -INSIDE + 0.12, points('0,0 0.055,0 0.06,0.02 0.06,0.12 0.04,0.14 0,0.14'), color, {
        sides: 12,
      });
      solid.spin(cx, y + 0.155, -INSIDE + 0.12, points('0,0 0.043,0 0.043,0.03 0,0.03'), '#d3145c', { sides: 12 });
    }
  }
  for (let i = 0; i < 5; i++) {
    const cx = x - half + 0.17 + (i * (half * 2 - 0.34)) / 4;
    solid.spin(cx, STEP, 0.1, points('0,0 0.14,0 0.16,0.06 0.15,0.17 0.12,0.2 0.15,0.225 0.13,0.23'), '#d9c08f', {
      sides: 14,
    });
    solid.ball(cx, STEP + 0.2, 0.1, 0.125, ['#f4ead2', '#d8892b', '#7a4a2a', '#e4c24a', '#b5432c'][i]!, {
      sides: 14,
      tall: 0.5,
    });
  }
};
const kites: Shop = (at, x, half) => {
  const { solid } = at,
    colors = ['#ff5d8f', '#ffd23f', '#2bb3a0', '#ff8a3c', '#5b7fe0', '#fff6e2'];
  for (let i = 0; i < 9; i++) {
    const row = i % 2,
      cx = x - half + 0.16 + (i * (half * 2 - 0.32)) / 8,
      cy = 0.52 - row * 0.08,
      z = -0.3 + row * 0.1;
    solid.sheet(points('-0.15,0 0,-0.17 0,0.14'), cx, cy, z, colors[i % 6]!, 0.1);
    solid.sheet(points('0,-0.17 0.15,0 0,0.14'), cx, cy, z, colors[(i + 2) % 6]!, 0.1);
    solid.rod([cx, cy - 0.17, z], [cx, cy + 0.14, z + 0.004], 0.005, '#5d3a22');
  }
  solid.box(x, STEP, 0.04, half * 2 - 0.3, 0.13, 0.2, '#8a5a35');
  solid.box(x, STEP + 0.13, 0.04, half * 2 - 0.24, 0.025, 0.25, '#c58d5a');
  for (let i = 0; i < 7; i++)
    solid.spin(
      x - half + 0.28 + i * ((half * 2 - 0.56) / 6),
      STEP + 0.155,
      0.06,
      points('0.05,0 0.05,0.02 0.025,0.02 0.025,0.08 0.05,0.08 0.05,0.1 0,0.1'),
      colors[i % 5]!,
      { sides: 12 },
    );
};

/** A shop that is open to the street, under a striped awning. */
function shop(at: House, x: number, wide: number, color: string, goods: Shop): void {
  const { solid, glass, shapes, lamps, bulbs, night } = at,
    half = wide / 2 - 0.09,
    high = 1.02;
  glass.box(x, STEP, -INSIDE, half * 2, high, 0.02, '#ffc778', { extra: night ? 0.75 : 0.42 });
  solid.box(x, STEP - 0.02, -INSIDE / 2, half * 2, 0.02, INSIDE, '#b48a62');
  for (const side of [-1, 1]) solid.box(x + side * (half + 0.01), STEP, -INSIDE / 2, 0.02, high, INSIDE, '#d9a066');
  solid.box(x, STEP + high, -INSIDE / 2, half * 2, 0.02, INSIDE, '#d9a066');
  goods(at, x, half);
  for (const side of [-0.5, 0.5]) {
    solid.rod([x + side * half, 0.98, -0.1], [x + side * half, 0.86, -0.1], 0.006, '#3b2c22');
    glass.ball(x + side * half, 0.83, -0.1, 0.034, '#fff0c0', { extra: 2.4 });
    bulbs.push([x + side * half, 0.83, 0.1, night ? 0.5 : 0.3]);
    lamps.push([x + side * half, 0.74, 0.04, '#ffb765', night ? 0.42 : 0.16]);
  }
  // the sign
  solid.box(x, 1.09, 0.05, half * 2 + 0.1, 0.25, 0.08, '#5a3b28');
  solid.box(x, 1.11, 0.093, half * 2 + 0.05, 0.21, 0.01, color, { extra: night ? 0.3 : 0.12 });
  solid.box(x, 1.185, 0.1, half * 0.95, 0.06, 0.01, '#fff7e4', { extra: night ? 0.7 : 0.35 });
  for (const side of [-1, 1])
    solid.ball(x + side * half * 0.72, 1.215, 0.1, 0.05, '#ffd257', { extra: 0.4, sides: 14 });
  // the awning, with a scalloped edge
  const stripes = 2 * Math.round(half / 0.13) + 1,
    each = (half * 2 + 0.12) / stripes;
  for (let i = 0; i < stripes; i++) {
    const cx = x - half - 0.06 + each * (i + 0.5),
      paint = i % 2 ? '#fff6e6' : color;
    solid.box(cx, 0.965, 0.24, each, 0.018, 0.42, paint, { tilt: 0.42 });
    shapes.push(
      painted(
        arch(cx, 0, 0, each / 2, 0.035, 0, 0.012)
          .rotateZ(Math.PI)
          .translate(cx * 2, 0.885, 0.425),
        paint,
      ),
    );
  }
  for (const side of [-1, 1])
    solid.rod([x + side * (half + 0.04), 0.88, 0.42], [x + side * (half + 0.04), 1.06, 0.06], 0.012, '#4a3b32');
}

/** The way in: an arch with a door, a fan of coloured glass and lamps on both sides. */
function gate(at: House, x: number): void {
  const { solid, glass, shapes, lamps, bulbs, night } = at,
    radius = 0.44,
    straight = 0.66;
  shapes.push(painted(arch(x, STEP, -0.02, radius + 0.12, straight, 0.12, 0.09), TRIM));
  shapes.push(painted(arch(x, STEP, 0.03, radius + 0.06, straight, 0.035, 0.07), STONE));
  solid.box(x, STEP + straight + radius - 0.03, 0.06, 0.13, 0.2, 0.14, TRIM);
  for (const side of [-1, 1]) {
    solid.box(x + side * (radius + 0.06), 0, 0.03, 0.18, 0.13, 0.14, STONE);
    solid.box(x + side * (radius + 0.06), STEP + straight - 0.03, 0.03, 0.17, 0.06, 0.13, TRIM);
  }
  // the door
  for (const side of [-1, 1]) {
    const cx = x + side * radius * 0.5;
    solid.box(cx, STEP, -0.16, radius - 0.012, straight, 0.04, '#1f7a6e');
    for (const [y, high] of [
      [0.05, 0.16],
      [0.25, 0.36],
    ] as const) {
      solid.box(cx, STEP + y, -0.137, radius - 0.12, high, 0.012, '#125b52');
      solid.box(cx, STEP + y + 0.03, -0.128, radius - 0.18, high - 0.06, 0.02, '#2b9385');
    }
    solid.ball(x + side * 0.045, STEP + 0.32, -0.12, 0.018, '#ffd257', { extra: 0.4 });
  }
  solid.box(x, STEP + straight, -0.14, radius * 2, 0.05, 0.08, TRIM);
  const panes = ['#ffc530', '#ff7a5c', '#5fd0bd', '#ffc530', '#5fd0bd', '#ff7a5c', '#ffc530'];
  panes.forEach((color, i) => {
    const from = (i / panes.length) * Math.PI,
      to = ((i + 1) / panes.length) * Math.PI,
      spot = (angle: number, r: number): [number, number] => [Math.cos(angle) * r, Math.sin(angle) * r];
    glass.sheet(
      [spot(from, 0.1), spot(from, radius), spot((from + to) / 2, radius), spot(to, radius), spot(to, 0.1)],
      x,
      STEP + straight + 0.05,
      -0.15,
      color,
      night ? 0.9 : 0.5,
    );
    const [ex, ey] = spot(from, radius);
    if (i) solid.rod([x, STEP + straight + 0.05, -0.14], [x + ex, STEP + straight + 0.05 + ey, -0.14], 0.011, TRIM);
  });
  shapes.push(painted(arch(x, STEP + straight + 0.05, -0.15, 0.11, 0, 0, 0.03), TRIM));
  // steps
  solid.box(x, 0, 0.12, radius * 2 + 0.3, STEP, 0.3, '#d8c6a5');
  solid.box(x, 0, 0.26, radius * 2 + 0.44, STEP / 2, 0.2, '#c9b592');
  for (const side of [-1, 1]) {
    const lx = x + side * (radius + 0.27);
    solid.rod([lx, 0.96, 0.02], [lx, 0.99, 0.12], 0.014, '#33403e');
    solid.spin(lx, 0.8, 0.12, points('0.02,0 0.045,0.03 0.055,0.13'), '#ffe2a0', { extra: 1.9, sides: 8 });
    solid.spin(lx, 0.93, 0.12, points('0.07,0 0.02,0.06 0,0.08'), '#33403e', { sides: 8 });
    bulbs.push([lx, 0.87, 0.22, night ? 0.75 : 0.35]);
    lamps.push([lx, 0.84, 0.24, '#ffc271', night ? 0.35 : 0.06]);
  }
}

/** Shops on both sides of the gate, and the pavement in front of them. */
function ground(night: boolean): House {
  const at = house(night),
    { solid, wall, shapes, random } = at,
    middle = WIDE / 2,
    full = WIDE - 0.2,
    gateHalf = 0.86,
    each = (WIDE / 2 - gateHalf - 0.36) / 2,
    high = 1.5;
  wall.box(middle, 1.09, -0.1, full, 1, 0.2, WALL);
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 2; i++) {
      const x = middle + side * (gateHalf + i * each);
      if (i < 2) solid.box(x, 0, -0.05, 0.18, 1.09, 0.2, STONE);
      if (i < 2) solid.box(x, 0, 0.02, 0.22, 0.12, 0.16, TRIM);
    }
    wall.box(side < 0 ? 0.31 : WIDE - 0.31, 0, -0.1, 0.42, 1.1, 0.2, WALL);
    // the wall around the arch
    const hole = 0.54;
    wall.box(middle + side * (hole + (gateHalf - hole) / 2), 0, -0.1, gateHalf - hole, 1.1, 0.2, WALL);
  }
  const over = new Shape();
  over.moveTo(middle - 0.56, 0.7);
  over.lineTo(middle - 0.56, 1.3);
  over.lineTo(middle + 0.56, 1.3);
  over.lineTo(middle + 0.56, 0.7);
  over.lineTo(middle + 0.5, 0.73);
  over.absarc(middle, STEP + 0.66, 0.5, 0, Math.PI, false);
  over.closePath();
  shapes.push(painted(new ExtrudeGeometry(over, { depth: 0.16, bevelEnabled: false }).translate(0, 0, -0.165), WALL));
  corners(at, 0.02, 0.68, 0);
  corners(at, 0.7, 0.66, 1);
  solid.box(middle, high - 0.13, 0.03, full + 0.08, 0.05, 0.1, STONE);
  solid.box(middle, high - 0.08, 0.05, full + 0.14, 0.035, 0.16, TRIM);
  solid.box(middle, high - 0.045, 0.06, full + 0.18, 0.025, 0.2, TRIM);
  const kinds: [string, Shop][] = [
    ['#d3145c', cloth],
    ['#f08a12', fruit],
    ['#3f6fd8', kites],
    ['#00897b', grocer],
  ];
  kinds.forEach(([color, goods], i) => {
    const side = i < 2 ? -1 : 1,
      from = i === 0 || i === 3 ? 1.5 : 0.5;
    shop(at, middle + side * (gateHalf + each * from), each - 0.08, color, goods);
  });
  gate(at, middle);
  for (const side of [-1, 1]) pots(solid, middle + side * 0.72 - (side < 0 ? 0.14 : 0.14), 0, 0.3, 2, random);
  pipe(at, 0.02, 2);
  return at;
}
/** Doesn't cast a shadow, or it would keep the light that comes back from the road. */
function pavement(): BufferGeometry {
  const solid = new Kit();
  solid.box(WIDE / 2, -0.1, 0.1, WIDE, 0.1, 1.0, '#c9b79c');
  for (let x = 0.35; x < WIDE; x += 0.62) solid.box(x, 0.001, 0.1, 0.012, 0.001, 1, '#a8967d');
  solid.box(WIDE / 2, 0.001, 0.36, WIDE, 0.001, 0.012, '#a8967d');
  solid.box(WIDE / 2, -0.1, 0.62, WIDE, 0.108, 0.07, '#eadfcb');
  return solid.build();
}

interface Shot {
  from: [x: number, y: number];
  size: [wide: number, high: number];
  sharp: number;
  /** Leaves the wall out, but not what it hides. */
  bare?: boolean;
  floor?: BufferGeometry;
}
/** How many times each picture is drawn, every time with light from somewhere else. */
const TIMES = 160;

class Studio {
  private readonly view = document.createElement('canvas');
  private readonly renderer = new WebGLRenderer({ canvas: this.view, alpha: true, antialias: false });
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    const { renderer } = this;
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.setClearColor('#000000', 0);
    renderer.setPixelRatio(1);
    this.quad.frustumCulled = false;
    plainGlow.side = DoubleSide; // curtains are flat
  }

  draw(at: House, sky: Sky, { from, size, sharp, bare, floor: ground }: Shot): string {
    const scene = new Scene(),
      uniforms = shared(),
      { night } = at;
    uniforms.uHaze.value.set(sky.haze);
    uniforms.uNight.value = night ? 1 : 0;
    const add = (shape: BufferGeometry, material: Material, shadows = true): void => {
        const mesh = new Mesh(shape, material);
        mesh.castShadow = mesh.receiveShadow = shadows;
        scene.add(mesh);
      },
      plaster = plasterMaterial(),
      solid = solidMaterial(uniforms),
      glow = glowMaterial();
    if (bare) plaster.colorWrite = false;
    add(at.wall.build(), plaster);
    add(at.solid.build(), solid);
    add(at.glass.build(), plainGlow);
    for (const shape of at.shapes) add(shape, solid);
    if (ground) {
      add(ground, solid);
      scene.children.at(-1)!.castShadow = false;
    }
    glow.uniforms['uAmt']!.value = night ? 0.62 : 0.3;
    for (const [x, y, z, wide] of at.bulbs)
      add(new PlaneGeometry(wide * 1.5, wide * 1.5).translate(x, y, z), glow, false);
    for (const [x, y, z, color, strength] of at.lamps) {
      const lamp = new PointLight(color, strength, 2.2);
      lamp.position.set(x, y, z);
      scene.add(lamp);
    }

    const centre = new Vector3(from[0] + size[0] / 2, from[1] + size[1] / 2, -0.4),
      sun = new DirectionalLight(sky.key, sky.keyAmt),
      dome = new DirectionalLight(),
      open = 0.75; // the share of the sky's light that can be blocked
    for (const light of [sun, dome]) {
      light.castShadow = true;
      light.target.position.copy(centre);
      light.shadow.mapSize.set(4096, 4096);
      light.shadow.normalBias = 0.006;
      light.shadow.bias = -0.0004;
      const { camera } = light.shadow;
      camera.left = camera.bottom = -7;
      camera.right = camera.top = 7;
      camera.near = 1;
      camera.far = 40;
      scene.add(light, light.target);
    }
    const strength = night ? 1.5 : 2.35;
    scene.add(new HemisphereLight(sky.fill, sky.bounce, strength * (1 - open)));
    scene.add(new AmbientLight(sky.key, night ? 0.25 : 0.4));

    const { renderer, quad, flat } = this,
      [wide, high] = size.map((units) => Math.round(units * sharp)) as [number, number],
      once = new WebGLRenderTarget(wide, high, { type: FloatType }),
      sum = new WebGLRenderTarget(wide, high, { type: FloatType, depthBuffer: false }),
      adding = new ShaderMaterial({
        uniforms: { uOnce: { value: once.texture } },
        transparent: true,
        depthTest: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: `uniform sampler2D uOnce; varying vec2 vAt;
          void main() { gl_FragColor = min(texture2D(uOnce, vAt), vec4(4.)) / ${TIMES}.; }`,
      }),
      showing = new ShaderMaterial({
        uniforms: { uSum: { value: sum.texture } },
        depthTest: false,
        blending: NoBlending,
        vertexShader: adding.vertexShader,
        fragmentShader: `uniform sampler2D uSum; varying vec2 vAt;
          void main() {
            vec4 sum = texture2D(uSum, vAt);
            gl_FragColor = vec4(sum.rgb / max(sum.a, .001), 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor = vec4(gl_FragColor.rgb, 1.) * clamp(sum.a, 0., 1.);
          }`,
      }),
      camera = new OrthographicCamera(),
      random = dice(3);
    renderer.setSize(wide, high, false);
    renderer.setRenderTarget(sum);
    renderer.clear();
    renderer.autoClear = true;
    camera.position.set(0, 0, 20);
    camera.updateMatrixWorld();
    camera.matrixAutoUpdate = false;
    for (let i = 0; i < TIMES; i++) {
      // a different part of each pixel every time, which smooths the edges
      const jx = (random() - 0.5) / sharp,
        jy = (random() - 0.5) / sharp;
      camera.projectionMatrix.makeOrthographic(
        from[0] + jx,
        from[0] + size[0] + jx,
        from[1] + size[1] + jy,
        from[1] + jy,
        1,
        40,
        camera.coordinateSystem,
      );
      // seen from a little above: what's closer is lower
      const { elements } = camera.projectionMatrix;
      elements[9] = -LOOK * elements[5]!;
      elements[13] = elements[13]! - LOOK * 20 * elements[5]!;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

      const side = sky.sunX > 0.5 ? 1 : -1;
      sun.position
        .set(side * 13, 17, 16)
        .add(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.6))
        .setLength(20)
        .add(centre);
      // spread evenly over a ball around the house
      const up = 1 - (2 * (i + 0.5)) / TIMES,
        around = i * 2.399963,
        out = Math.sqrt(1 - up * up);
      dome.position
        .set(Math.cos(around) * out, up, Math.sin(around) * out)
        .multiplyScalar(20)
        .add(centre);
      dome.color.set(sky.bounce).lerp(new Color(sky.fill), up * 0.5 + 0.5);
      dome.intensity = 4 * strength * open;
      renderer.setRenderTarget(once);
      renderer.clear();
      renderer.render(scene, camera);
      quad.material = adding;
      renderer.setRenderTarget(sum);
      renderer.autoClear = false;
      renderer.render(quad, flat);
      renderer.autoClear = true;
    }
    quad.material = showing;
    renderer.setRenderTarget(null);
    renderer.render(quad, flat);
    const picture = this.view.toDataURL('image/webp', bare ? 0.86 : 0.8);
    scene.traverse((thing) => {
      if (thing instanceof Mesh) (thing.geometry as BufferGeometry).dispose();
    });
    for (const thing of [once, sum, adding, showing, plaster, solid, glow, sun, dome]) thing.dispose();
    return picture;
  }
}

export async function flats(save: (name: string, data: string) => Promise<void>): Promise<void> {
  const studio = new Studio();
  for (const mode of ['light', 'dark'] as const) {
    const night = mode === 'dark',
      sky = night
        ? { ...SKIES.dark.buy, key: '#ccd3f2', fill: '#7d8db0', bounce: '#6b5058' }
        : { ...SKIES.light.buy, key: '#fff0d6', fill: '#dce6f2' },
      picture = async (part: string, at: House, shot: Shot) =>
        save(`art/flats-${part}-${mode}.webp`, studio.draw(at, sky, shot));
    await picture('roof', roof(night), { from: [0, TOP], size: [WIDE, ROOF], sharp: SHARP });
    await picture('floors', floors(night), { from: [0, BASE], size: [WIDE, FLOOR * REPEAT], sharp: SHARP });
    await picture('ground', ground(night), {
      from: [0, 1.5 - GROUND],
      size: [WIDE, GROUND],
      sharp: SHARP,
      floor: pavement(),
    });
    await picture('windows', sheet(night), {
      from: [EDGE, BASE],
      size: [CELL * KINDS, FLOOR * STATES.length],
      sharp: SHARP * 2,
      bare: true,
    });
  }
}
