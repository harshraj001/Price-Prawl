import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

const c0 = new Color(),
  cache = new Map<string, [number, number, number]>();
const rgb = (hex: string): [number, number, number] => {
  let c = cache.get(hex);
  if (!c) {
    c0.set(hex);
    c = [c0.r, c0.g, c0.b];
    cache.set(hex, c);
  }
  return c;
};
type P3 = [number, number, number];

/** Collects many small shapes into one geometry, so a whole city is a handful of draw calls. */
export class Kit {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private ext: number[] = [];
  private idx: number[] = [];
  get empty(): boolean {
    return this.idx.length === 0;
  }
  private vert(p: P3, n: P3, c: P3, e: number): void {
    this.pos.push(...p);
    this.nor.push(...n);
    this.col.push(...c);
    this.ext.push(e);
  }
  /** A box standing on y, centred on x and z. `turn` rotates it round its own upright axis. `extra` is handed to the shader. */
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    { turn = 0, tilt = 0, extra = 0, skip = '' }: { turn?: number; tilt?: number; extra?: number; skip?: string } = {},
  ): this {
    const c = rgb(color),
      ct = Math.cos(turn),
      st = Math.sin(turn),
      cx = Math.cos(tilt),
      sx = Math.sin(tilt),
      a = w / 2,
      b = d / 2;
    const put = (p: P3): P3 => {
        const y1 = p[1] * cx - p[2] * sx,
          z1 = p[1] * sx + p[2] * cx;
        return [x + p[0] * ct + z1 * st, y + y1, z - p[0] * st + z1 * ct];
      },
      dir = (p: P3): P3 => {
        const q = put(p);
        return [q[0] - x, q[1] - y, q[2] - z];
      };
    const F: [string, P3, P3[]][] = [
      [
        'f',
        [0, 0, 1],
        [
          [-a, 0, b],
          [a, 0, b],
          [a, h, b],
          [-a, h, b],
        ],
      ],
      [
        'b',
        [0, 0, -1],
        [
          [a, 0, -b],
          [-a, 0, -b],
          [-a, h, -b],
          [a, h, -b],
        ],
      ],
      [
        'r',
        [1, 0, 0],
        [
          [a, 0, b],
          [a, 0, -b],
          [a, h, -b],
          [a, h, b],
        ],
      ],
      [
        'l',
        [-1, 0, 0],
        [
          [-a, 0, -b],
          [-a, 0, b],
          [-a, h, b],
          [-a, h, -b],
        ],
      ],
      [
        't',
        [0, 1, 0],
        [
          [-a, h, b],
          [a, h, b],
          [a, h, -b],
          [-a, h, -b],
        ],
      ],
      [
        'u',
        [0, -1, 0],
        [
          [-a, 0, -b],
          [a, 0, -b],
          [a, 0, b],
          [-a, 0, b],
        ],
      ],
    ];
    for (const [k, n, v] of F) {
      if (skip.includes(k)) continue;
      const i = this.pos.length / 3;
      for (const p of v) this.vert(put(p), dir(n), c, extra);
      this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    return this;
  }
  /** A shape turned on a lathe: pairs of radius and height, drawn from the bottom up. */
  spin(
    x: number,
    y: number,
    z: number,
    profile: [number, number][],
    color: string,
    { sides = 14, extra = 0, squash = 1, lean = 0 } = {},
  ): this {
    const c = rgb(color);
    let i = this.pos.length / 3;
    for (let s = 0; s < profile.length - 1; s++) {
      const [r0, h0] = profile[s]!,
        [r1, h1] = profile[s + 1]!,
        l = Math.hypot(h1 - h0, r0 - r1) || 1,
        nr = (h1 - h0) / l,
        ny = (r0 - r1) / l;
      i = this.pos.length / 3;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2,
          cs = Math.cos(a),
          sn = Math.sin(a);
        this.vert([x + cs * r0 + h0 * lean, y + h0, z + sn * r0 * squash], [cs * nr, ny, sn * nr], c, extra);
        this.vert([x + cs * r1 + h1 * lean, y + h1, z + sn * r1 * squash], [cs * nr, ny, sn * nr], c, extra);
      }
      for (let k = 0; k < sides; k++) {
        const a = i + k * 2;
        this.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    return this;
  }
  ball(x: number, y: number, z: number, r: number, color: string, { sides = 10, extra = 0, tall = 1 } = {}): this {
    const n = 6;
    return this.spin(
      x,
      y - r * tall,
      z,
      Array.from({ length: n + 1 }, (_, i) => {
        const a = (i / n) * Math.PI;
        return [Math.sin(a) * r, (1 - Math.cos(a)) * r * tall] as [number, number];
      }),
      color,
      { sides, extra },
    );
  }
  /** A thin rod between two points. */
  rod(a: P3, b: P3, r: number, color: string, extra = 0): this {
    const c = rgb(color),
      d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...d) || 1,
      u: P3 = [d[0] / l, d[1] / l, d[2] / l],
      s: P3 = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let e: P3 = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]];
    const el = Math.hypot(...e);
    e = [e[0] / el, e[1] / el, e[2] / el];
    const f: P3 = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]],
      i = this.pos.length / 3,
      n = 5;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2,
        cs = Math.cos(t),
        sn = Math.sin(t),
        m: P3 = [e[0] * cs + f[0] * sn, e[1] * cs + f[1] * sn, e[2] * cs + f[2] * sn];
      this.vert([a[0] + m[0] * r, a[1] + m[1] * r, a[2] + m[2] * r], m, c, extra);
      this.vert([b[0] + m[0] * r, b[1] + m[1] * r, b[2] + m[2] * r], m, c, extra);
    }
    for (let k = 0; k < n; k++) {
      const q = i + k * 2;
      this.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
    }
    return this;
  }
  /** Any flat outline standing in x and y, seen from both sides. */
  sheet(points: [number, number][], x: number, y: number, z: number, color: string, extra = 0, tilt = 0): this {
    const c = rgb(color),
      i = this.pos.length / 3;
    for (const [px, py] of points) this.vert([x + px, y + py, z + py * tilt], [0, 0.2, 0.98], c, extra);
    for (let k = 1; k < points.length - 1; k++) this.idx.push(i, i + k, i + k + 1);
    return this;
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('extra', new Float32BufferAttribute(this.ext, 1));
    g.setIndex(this.idx);
    return g;
  }
}

/** The front and sides of a building. The shader paints windows, rooms, shopfronts and wear onto them. */
export class Walls {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private uv: number[] = [];
  private info: number[] = [];
  private idx: number[] = [];
  /** uv holds distance from the left edge and from the top, in units. info holds width, height, style and a random seed. */
  face(o: P3, along: P3, w: number, h: number, n: P3, color: string, style: number, seed: number, top = 0): void {
    const c = rgb(color),
      i = this.pos.length / 3;
    for (const [s, t] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      this.pos.push(o[0] + along[0] * w * s, o[1] + h * t, o[2] + along[2] * w * s);
      this.nor.push(...n);
      this.col.push(...c);
      this.uv.push(w * s, h * (1 - t) + top);
      this.info.push(w, h, style, seed);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('info', new Float32BufferAttribute(this.info, 4));
    g.setIndex(this.idx);
    return g;
  }
}
/** The same numbers every time for the same seed, so a product always gets the same street. */
export const dice = (seed: number) => {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
};
