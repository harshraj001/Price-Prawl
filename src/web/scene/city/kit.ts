import { Box3, type BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Sphere } from 'three';

export type Place = [x: number, y: number, z: number];

/** Random numbers that come out the same every time for the same seed, so a product always gets the same street. */
export type Dice = () => number;
export const dice = (seed: number): Dice => {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
};
export const oneOf = <T>(list: readonly T[], random: Dice): T => list[(random() * list.length) | 0]!;

/** Corners written like in an SVG polygon: "0,0 0.3,0 0.3,0.5". */
export const points = (text: string): [x: number, y: number][] => corners(text);
const corners = <T extends number[]>(text: string): T[] =>
  text.split(' ').map((corner) => corner.split(',').map(Number) as T);

const mixer = new Color(),
  known = new Map<string, Place>();
function rgb(hex: string): Place {
  let color = known.get(hex);
  if (!color) {
    mixer.set(hex);
    color = [mixer.r, mixer.g, mixer.b];
    known.set(hex, color);
  }
  return color;
}

/** Everything the graphics card wants to know about each corner, in plain lists until the end. */
class Lists {
  protected readonly places: number[] = [];
  protected readonly normals: number[] = [];
  protected readonly colors: number[] = [];
  protected readonly triangles: number[] = [];
  /** The number of corners so far, which is also the number of the next one. */
  protected get next(): number {
    return this.places.length / 3;
  }
  protected geometry(own: Record<string, BufferAttribute>): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.places, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    for (const [name, values] of Object.entries(own)) geometry.setAttribute(name, values);
    geometry.setIndex(this.triangles);
    // Good enough to know what is near and what is out of sight. Three.js would look for the farthest corner, which is slow
    geometry.boundingSphere = new Sphere();
    new Box3().setFromArray(geometry.getAttribute('position').array).getBoundingSphere(geometry.boundingSphere);
    return geometry;
  }
}

// A box's six sides: a letter to leave it out by, which way it faces, and its corners.
// Corners are 1 or -1 for right or left, 1 or 0 for top or bottom, 1 or -1 for front or back
const SIDES: [name: string, normal: Place, corners: Place[]][] = [
  ['f', [0, 0, 1], corners('-1,0,1 1,0,1 1,1,1 -1,1,1')],
  ['b', [0, 0, -1], corners('1,0,-1 -1,0,-1 -1,1,-1 1,1,-1')],
  ['r', [1, 0, 0], corners('1,0,1 1,0,-1 1,1,-1 1,1,1')],
  ['l', [-1, 0, 0], corners('-1,0,-1 -1,0,1 -1,1,1 -1,1,-1')],
  ['t', [0, 1, 0], corners('-1,1,1 1,1,1 1,1,-1 -1,1,-1')],
  ['u', [0, -1, 0], corners('-1,0,-1 1,0,-1 1,0,1 -1,0,1')],
];

/** Collects many small shapes into one geometry, so a whole city is a handful of draw calls. */
export class Kit extends Lists {
  private readonly extras: number[] = [];

  private corner(place: Place, normal: Place, color: Place, extra: number): void {
    this.places.push(...place);
    this.normals.push(...normal);
    this.colors.push(...color);
    this.extras.push(extra);
  }

  /** A box standing on y, centred on x and z. `tilt` leans it towards us. `extra` is handed to the shader. */
  box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: string,
    { tilt = 0, extra = 0, skip = '' }: { tilt?: number; extra?: number; skip?: string } = {},
  ): void {
    const paint = rgb(color),
      cos = Math.cos(tilt),
      sin = Math.sin(tilt),
      lean = (py: number, pz: number): [number, number] => [py * cos - pz * sin, py * sin + pz * cos];
    for (const [name, normal, four] of SIDES) {
      if (skip.includes(name)) continue;
      const first = this.next,
        facing: Place = [normal[0], ...lean(normal[1], normal[2])];
      for (const [cx, cy, cz] of four) {
        const [py, pz] = lean(cy * height, cz * (depth / 2));
        this.corner([x + cx * (width / 2), y + py, z + pz], facing, paint, extra);
      }
      this.triangles.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }

  /** A shape turned on a lathe: pairs of radius and height, from the bottom up. */
  spin(
    x: number,
    y: number,
    z: number,
    profile: [radius: number, height: number][],
    color: string,
    { sides = 14, extra = 0, lean = 0 } = {},
  ): void {
    const paint = rgb(color);
    for (let i = 0; i < profile.length - 1; i++) {
      const edge = [profile[i]!, profile[i + 1]!] as const,
        [[r0, h0], [r1, h1]] = edge,
        slope = Math.hypot(h1 - h0, r0 - r1) || 1,
        out = (h1 - h0) / slope,
        up = (r0 - r1) / slope,
        first = this.next;
      for (let k = 0; k <= sides; k++) {
        const angle = (k / sides) * Math.PI * 2,
          cos = Math.cos(angle),
          sin = Math.sin(angle);
        for (const [r, h] of edge)
          this.corner([x + cos * r + h * lean, y + h, z + sin * r], [cos * out, up, sin * out], paint, extra);
      }
      for (let k = 0; k < sides; k++) {
        const a = first + k * 2;
        this.triangles.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }

  ball(x: number, y: number, z: number, radius: number, color: string, { sides = 10, extra = 0, tall = 1 } = {}): void {
    const rings = 6,
      profile = Array.from({ length: rings + 1 }, (_, i): [number, number] => {
        const angle = (i / rings) * Math.PI;
        return [Math.sin(angle) * radius, (1 - Math.cos(angle)) * radius * tall];
      });
    this.spin(x, y - radius * tall, z, profile, color, { sides, extra });
  }

  /** A thin five-sided rod between two points. */
  rod(from: Place, to: Place, radius: number, color: string, extra = 0): void {
    const paint = rgb(color),
      way: Place = [to[0] - from[0], to[1] - from[1], to[2] - from[2]],
      length = Math.hypot(...way) || 1,
      along: Place = [way[0] / length, way[1] / length, way[2] / length],
      // two directions at right angles to the rod, to go round it with
      helper: Place = Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0],
      side = cross(along, helper),
      size = Math.hypot(...side),
      a: Place = [side[0] / size, side[1] / size, side[2] / size],
      b = cross(along, a),
      first = this.next,
      sides = 5;
    for (let k = 0; k <= sides; k++) {
      const angle = (k / sides) * Math.PI * 2,
        cos = Math.cos(angle),
        sin = Math.sin(angle),
        out: Place = [a[0] * cos + b[0] * sin, a[1] * cos + b[1] * sin, a[2] * cos + b[2] * sin];
      for (const end of [from, to])
        this.corner([end[0] + out[0] * radius, end[1] + out[1] * radius, end[2] + out[2] * radius], out, paint, extra);
    }
    for (let k = 0; k < sides; k++) {
      const q = first + k * 2;
      this.triangles.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
    }
  }

  /** Any flat outline standing upright, seen from both sides. */
  sheet(outline: [number, number][], x: number, y: number, z: number, color: string, extra = 0, tilt = 0): void {
    const paint = rgb(color),
      first = this.next;
    for (const [px, py] of outline) this.corner([x + px, y + py, z + py * tilt], [0, 0.2, 0.98], paint, extra);
    for (let k = 1; k < outline.length - 1; k++) this.triangles.push(first, first + k, first + k + 1);
  }

  /** A net or a cloth that hangs in folds. It swings in the wind, more at the bottom than at the top. */
  drape(x: number, y: number, z: number, width: number, height: number, color: string, fold = 0.42): void {
    const paint = rgb(color),
      first = this.next,
      columns = Math.max(4, Math.round((width / fold) * 6)),
      rows = [0, 0.5, 1];
    for (const row of rows)
      for (let i = 0; i <= columns; i++) {
        const at = (width * i) / columns,
          angle = (at / fold) * Math.PI * 2 + Math.sin(at * 1.7) * 0.8,
          deep = 0.035 + row * 0.03,
          slope = -Math.cos(angle) * deep * 9,
          size = Math.hypot(slope, 1),
          sag = row === 1 ? Math.sin(angle * 0.5) * 0.05 : 0;
        this.corner(
          [x + at, y - height * row + sag, z + Math.sin(angle) * deep],
          [slope / size, 0.1, 1 / size],
          paint,
          -0.03 - row * 0.12,
        );
      }
    for (let row = 0; row < rows.length - 1; row++)
      for (let i = 0; i < columns; i++) {
        const a = first + row * (columns + 1) + i,
          b = a + columns + 1;
        this.triangles.push(b, b + 1, a, a, b + 1, a + 1);
      }
  }

  build(): BufferGeometry {
    return this.geometry({ extra: new Float32BufferAttribute(this.extras, 1) });
  }
}
const cross = (a: Place, b: Place): Place => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const UNIT = points('0,0 1,0 1,1 0,1');

/** Flat pieces with a picture from the sheet in signs.ts: the picture in one colour on a ground of another. */
export class Signs extends Lists {
  private readonly uvs: number[] = [];
  private readonly grounds: number[] = [];

  /** Centred on x and y, facing us. `part` is its place on the sheet, and `glow` how much it shines in the evening. */
  put(
    [x, y, z]: Place,
    width: number,
    height: number,
    ink: string,
    ground: string,
    part: [left: number, bottom: number, right: number, top: number],
    glow = 0,
  ): void {
    const first = this.next;
    for (const [s, t] of UNIT) {
      this.places.push(x + (s - 0.5) * width, y + (t - 0.5) * height, z);
      this.normals.push(0, 0, 1);
      this.colors.push(...rgb(ink));
      this.uvs.push(part[0] + (part[2] - part[0]) * s, part[1] + (part[3] - part[1]) * t);
      this.grounds.push(...rgb(ground), glow);
    }
    this.triangles.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  build(): BufferGeometry {
    return this.geometry({
      uv: new Float32BufferAttribute(this.uvs, 2),
      ground: new Float32BufferAttribute(this.grounds, 4),
    });
  }
}

/** The front and sides of buildings. The shader paints windows, rooms and wear onto them. */
export class Walls extends Lists {
  private readonly uvs: number[] = [];
  private readonly infos: number[] = [];

  /**
   * Starts at a bottom corner and goes `width` along. The shader needs to know its size, its style and a random seed.
   * `whole` is the height of the house, when a neighbour hides the lower part of this wall.
   */
  face(
    from: Place,
    along: Place,
    width: number,
    height: number,
    normal: Place,
    color: string,
    style: number,
    seed: number,
    whole = height,
  ): void {
    const paint = rgb(color),
      first = this.next;
    for (const [s, t] of UNIT) {
      this.places.push(from[0] + along[0] * width * s, from[1] + height * t, from[2] + along[2] * width * s);
      this.normals.push(...normal);
      this.colors.push(...paint);
      this.uvs.push(width * s, height * (1 - t)); // measured from the top left
      this.infos.push(width, whole, style, seed);
    }
    this.triangles.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  build(): BufferGeometry {
    return this.geometry({
      uv: new Float32BufferAttribute(this.uvs, 2),
      info: new Float32BufferAttribute(this.infos, 4),
    });
  }
}
