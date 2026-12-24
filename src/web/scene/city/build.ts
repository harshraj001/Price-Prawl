import { dice, Kit, Walls } from './kit';

/** One stretch of time at one price. x runs from 0 to 1 across the view, y is the roof height in units. */
export interface Roof {
  a: number;
  b: number;
  y: number;
  gap?: boolean;
  low?: boolean;
}
export interface Festival {
  a: number;
  b: number;
}
export interface Built {
  walls: Walls;
  solid: Kit;
  far: Kit;
  bulbs: [number, number, number, number][];
  perches: [number, number, number][];
}
export const DEPTH = 3.4;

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
];
const ROOF = ['#a9866a', '#b7a58c', '#9a6f58', '#8f9890', '#b08f78'];
const CLOTH = ['#ff5d8f', '#fffaf0', '#2bb3a0', '#ffc530', '#5b7fe0', '#f58a3c', '#f3f7f6', '#d3145c'];

function tank(k: Kit, x: number, y: number, z: number, s: number): void {
  for (const [dx, dz] of [
    [-0.26, -0.26],
    [0.26, -0.26],
    [-0.26, 0.26],
    [0.26, 0.26],
  ] as const)
    k.rod([x + dx * s, y, z + dz * s], [x + dx * s, y + 0.34 * s, z + dz * s], 0.028 * s, '#6d5a4d');
  k.box(x, y + 0.32 * s, z, 0.72 * s, 0.05 * s, 0.72 * s, '#8a7463');
  const p: [number, number][] = [
    [0.0, 0],
    [0.33, 0],
    [0.33, 0.14],
    [0.355, 0.155],
    [0.33, 0.17],
    [0.33, 0.34],
    [0.355, 0.355],
    [0.33, 0.37],
    [0.33, 0.55],
    [0.355, 0.565],
    [0.3, 0.6],
    [0.14, 0.72],
    [0.14, 0.78],
    [0, 0.79],
  ];
  k.spin(
    x,
    y + 0.37 * s,
    z,
    p.map(([r, h]) => [r * s, h * s]),
    '#2b2f36',
    { sides: 18 },
  );
  k.rod([x + 0.34 * s, y, z], [x + 0.34 * s, y + 0.6 * s, z], 0.02 * s, '#c9c2b6');
}
function cabin(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  color: string,
  r: () => number,
  bulbs: Built['bulbs'],
): void {
  k.box(x, y, z, w, 0.98, 1.1, color, { skip: 'u' });
  k.box(x, y + 0.98, z, w + 0.16, 0.07, 1.24, '#8d7b69');
  const dx = (r() - 0.5) * w * 0.4;
  k.box(x + dx, y, z + 0.555, 0.4, 0.74, 0.03, r() < 0.5 ? '#2f6f68' : '#8c3b2c');
  k.box(x + dx, y + 0.78, z + 0.65, 0.56, 0.035, 0.24, '#6e5a4c');
  k.box(x + dx + 0.32, y + 0.62, z + 0.57, 0.07, 0.09, 0.06, '#ffd98a', { extra: 2.2 });
  bulbs.push([x + dx + 0.32, y + 0.66, z + 0.66, 0.6]);
}
function dish(k: Kit, x: number, y: number, z: number, s: number): void {
  k.rod([x, y, z], [x, y + 0.42 * s, z], 0.024, '#7a828a');
  k.spin(
    x,
    y + 0.42 * s,
    z,
    [
      [0.02, 0],
      [0.15 * s, 0.03],
      [0.25 * s, 0.09],
      [0.3 * s, 0.16],
    ],
    '#dfe5e6',
    { sides: 16, lean: 1.1 },
  );
  k.rod([x, y + 0.42 * s, z], [x + 0.3 * s, y + 0.72 * s, z + 0.1], 0.012, '#7a828a');
}
function aerial(k: Kit, x: number, y: number, z: number): void {
  k.rod([x, y, z], [x, y + 1.25, z], 0.018, '#5b6269');
  for (let i = 0; i < 4; i++)
    k.rod([x - 0.22 + i * 0.03, y + 0.86 + i * 0.1, z], [x + 0.22 - i * 0.03, y + 0.86 + i * 0.1, z], 0.01, '#5b6269');
}
function pots(k: Kit, x: number, y: number, z: number, n: number, r: () => number): void {
  for (let i = 0; i < n; i++) {
    const px = x + i * 0.3,
      s = 0.75 + r() * 0.45;
    k.spin(
      px,
      y,
      z,
      [
        [0, 0],
        [0.08 * s, 0],
        [0.115 * s, 0.17 * s],
        [0.13 * s, 0.17 * s],
        [0.13 * s, 0.2 * s],
        [0, 0.2 * s],
      ],
      '#b5573a',
      { sides: 10 },
    );
    const g = ['#3f8f55', '#5aa564', '#2f7a50', '#79b356'][(r() * 4) | 0]!;
    const kind = r();
    if (kind < 0.35)
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * Math.PI * 2;
        k.sheet(
          [
            [-0.025, 0],
            [0.025, 0],
            [0.0, 0.42 * s],
          ],
          px + Math.cos(a) * 0.05,
          y + 0.18 * s,
          z + Math.sin(a) * 0.05,
          g,
          0,
          Math.cos(a * 2) * 0.6,
        );
      }
    else {
      k.ball(px, y + 0.34 * s, z, 0.15 * s, g, { sides: 8 });
      k.ball(px + 0.08 * s, y + 0.45 * s, z + 0.03, 0.1 * s, g, { sides: 7 });
      k.ball(px - 0.09 * s, y + 0.42 * s, z - 0.02, 0.11 * s, g, { sides: 7 });
      if (kind > 0.7)
        for (let j = 0; j < 5; j++)
          k.ball(
            px + (r() - 0.5) * 0.26 * s,
            y + (0.36 + r() * 0.18) * s,
            z + 0.12 * s,
            0.032 * s,
            ['#ff5d8f', '#ffc530', '#fff2e8'][j % 3]!,
            { sides: 6 },
          );
    }
  }
}
function washing(k: Kit, x: number, y: number, z: number, w: number, r: () => number): void {
  const h = 0.95;
  k.rod([x - w / 2, y, z], [x - w / 2, y + h + 0.05, z], 0.022, '#7b6a5c');
  k.rod([x + w / 2, y, z], [x + w / 2, y + h + 0.05, z], 0.022, '#7b6a5c');
  const dip = (t: number) => y + h - 0.1 * (1 - (2 * t - 1) ** 2);
  for (let i = 0; i < 8; i++)
    k.rod(
      [x - w / 2 + (w * i) / 8, dip(i / 8), z],
      [x - w / 2 + (w * (i + 1)) / 8, dip((i + 1) / 8), z],
      0.007,
      '#e9e2d4',
    );
  let u = 0.07;
  while (u < 0.86) {
    const c = CLOTH[(r() * CLOTH.length) | 0]!,
      kind = r(),
      ww = kind < 0.4 ? 0.3 : kind < 0.75 ? 0.24 : 0.46,
      top = dip(u + ww / w / 2),
      px = x - w / 2 + u * w;
    if (u + ww / w > 0.96) break;
    if (kind < 0.4)
      k.sheet(
        [
          [0, 0],
          [0.09, -0.02],
          [0.15, -0.05],
          [0.21, -0.02],
          [0.3, 0],
          [0.38, -0.12],
          [0.3, -0.16],
          [0.28, -0.42],
          [0.02, -0.42],
          [0, -0.16],
          [-0.08, -0.12],
        ],
        px,
        top,
        z,
        c,
        -0.7,
      );
    else if (kind < 0.75) {
      k.sheet(
        [
          [0, 0],
          [0.24, 0],
          [0.24, -0.1],
          [0, -0.1],
        ],
        px,
        top,
        z,
        c,
        -0.6,
      );
      k.sheet(
        [
          [0, -0.09],
          [0.11, -0.09],
          [0.1, -0.5],
          [0.0, -0.5],
        ],
        px,
        top,
        z,
        c,
        -0.8,
      );
      k.sheet(
        [
          [0.13, -0.09],
          [0.24, -0.09],
          [0.24, -0.5],
          [0.14, -0.5],
        ],
        px,
        top,
        z,
        c,
        -0.8,
      );
    } else {
      k.sheet(
        [
          [0, 0],
          [0.46, 0],
          [0.46, -0.56],
          [0, -0.56],
        ],
        px,
        top,
        z,
        c,
        -0.95,
      );
      k.sheet(
        [
          [0, -0.48],
          [0.46, -0.48],
          [0.46, -0.52],
          [0, -0.52],
        ],
        px,
        top,
        z + 0.006,
        '#ffc530',
        -0.95,
      );
    }
    u += ww / w + 0.035;
  }
}
function solar(k: Kit, x: number, y: number, z: number): void {
  for (let i = 0; i < 2; i++) {
    const px = x + i * 0.62;
    k.rod([px, y, z - 0.18], [px, y + 0.42, z - 0.18], 0.02, '#7a828a');
    k.box(px, y + 0.14, z + 0.06, 0.56, 0.03, 0.74, '#1c3557', { tilt: -0.55 });
    for (let j = -1; j <= 1; j++)
      k.box(px + j * 0.17, y + 0.172, z + 0.05, 0.012, 0.006, 0.72, '#8fb1d6', { tilt: -0.55 });
  }
}
function cot(k: Kit, x: number, y: number, z: number, r: () => number): void {
  for (const [a, b] of [
    [-0.4, -0.2],
    [0.4, -0.2],
    [-0.4, 0.2],
    [0.4, 0.2],
  ] as const)
    k.box(x + a, y, z + b, 0.05, 0.26, 0.05, '#7d4f33');
  k.box(x, y + 0.2, z, 0.86, 0.05, 0.46, '#d8b98c');
  k.box(x, y + 0.25, z, 0.8, 0.045, 0.4, CLOTH[(r() * 8) | 0]!);
  k.box(x - 0.3, y + 0.28, z, 0.18, 0.06, 0.32, '#fff5e4');
}
function pigeonhole(k: Kit, x: number, y: number, z: number): void {
  k.box(x, y + 0.2, z, 0.62, 0.5, 0.4, '#c58d5a');
  k.box(x, y + 0.7, z, 0.74, 0.05, 0.52, '#8c4a34');
  for (let i = 0; i < 6; i++)
    k.box(x - 0.19 + (i % 3) * 0.19, y + 0.27 + ((i / 3) | 0) * 0.21, z + 0.205, 0.11, 0.13, 0.01, '#33231c');
  k.box(x, y, z, 0.08, 0.2, 0.08, '#7d4f33');
}
function hoarding(k: Kit, x: number, y: number, z: number, w: number, r: () => number, bulbs: Built['bulbs']): void {
  const c = ['#d3145c', '#00897b', '#e08a00', '#3f5fc0'][(r() * 4) | 0]!;
  for (const s of [-1, 1]) {
    k.rod([x + s * w * 0.36, y, z], [x + s * w * 0.36, y + 1.45, z], 0.035, '#5b5048');
    k.rod([x + s * w * 0.36, y, z - 0.5], [x + s * w * 0.36, y + 0.9, z], 0.022, '#5b5048');
  }
  k.box(x, y + 0.55, z + 0.03, w, 0.95, 0.06, '#4b423b');
  k.box(x, y + 0.6, z + 0.065, w - 0.1, 0.85, 0.01, c, { extra: 0.55 });
  const t = r();
  if (t < 0.5) {
    for (let i = 0; i < 3; i++)
      k.ball(x - w * 0.26 + i * w * 0.26, y + 1.02, z + 0.08, 0.13, '#ffe08a', { extra: 0.6, sides: 12 });
    k.box(x, y + 0.68, z + 0.08, w * 0.62, 0.09, 0.01, '#fff6e2', { extra: 0.6 });
  } else {
    k.sheet(
      [
        [-0.3, 0],
        [0.1, 0.22],
        [0.36, 0.0],
        [0.1, -0.22],
      ],
      x - 0.05,
      y + 1.06,
      z + 0.08,
      '#ffb066',
      0.7,
    );
    k.sheet(
      [
        [0, 0],
        [0.2, 0.17],
        [0.2, -0.17],
      ],
      x + 0.24,
      y + 1.06,
      z + 0.082,
      '#ffb066',
      0.7,
    );
    k.box(x, y + 0.68, z + 0.08, w * 0.5, 0.08, 0.01, '#fff6e2', { extra: 0.6 });
  }
  bulbs.push([x, y + 1, z + 0.3, 1.5]);
}

/** Puts a street together from the roofs. */
export function build(
  roofs: Roof[],
  W: number,
  seed: number,
  festivals: Festival[],
  opts: { street: boolean; wide: (z: number) => number },
): Built {
  const r = dice(seed),
    walls = new Walls(),
    solid = new Kit(),
    far = new Kit(),
    bulbs: Built['bulbs'] = [],
    perches: Built['perches'] = [];
  // neighbouring days with different prices become one building with a stepped roof, unless it gets too wide
  const groups: Roof[][] = [];
  let cur: Roof[] = [],
    span = 0,
    want = 1.7 + r() * 1.5;
  for (const s of roofs) {
    const w = (s.b - s.a) * W;
    if (cur.length && (cur[0]!.gap !== s.gap || span + w > want * 1.35)) {
      groups.push(cur);
      cur = [];
      span = 0;
      want = 1.7 + r() * 1.7;
    }
    cur.push(s);
    span += w;
    if (span >= want) {
      groups.push(cur);
      cur = [];
      span = 0;
      want = 1.7 + r() * 1.7;
    }
  }
  if (cur.length) groups.push(cur);
  let lastPaint = -1,
    prop = (r() * 9) | 0;
  groups.forEach((g, gi) => {
    let paint = (r() * PAINT.length) | 0;
    if (paint === lastPaint) paint = (paint + 5) % PAINT.length;
    lastPaint = paint;
    const color = PAINT[paint]!,
      roofC = ROOF[(r() * ROOF.length) | 0]!,
      style = [0, 0, 1, 2, 3, 4, 0, 1][(r() * 8) | 0]!,
      id = r() * 10 + gi,
      front = -r() * 0.28,
      gx0 = g[0]!.a * W,
      gx1 = g.at(-1)!.b * W,
      gap = !!g[0]!.gap;
    g.forEach((s, i) => {
      const x0 = s.a * W,
        x1 = s.b * W,
        w = x1 - x0,
        y = s.y,
        mid = (x0 + x1) / 2;
      if (w < 0.004) return;
      const wallC = gap ? '#b9c4bd' : color,
        st = gap ? 6 : w < 0.5 ? 6 : style;
      walls.face([x0, 0, front], [1, 0, 0], w, y, [0, 0, 1], wallC, st, id);
      const L = g[i - 1]?.y ?? 0,
        R = g[i + 1]?.y ?? 0;
      if (L < y)
        walls.face(
          [x0, L, front - DEPTH],
          [0, 0, 1],
          DEPTH,
          y - L,
          [-1, 0, 0],
          wallC,
          gap ? 6 : style === 3 ? 3 : 4,
          id + 1,
        );
      if (R < y)
        walls.face([x1, R, front], [0, 0, -1], DEPTH, y - R, [1, 0, 0], wallC, gap ? 6 : style === 3 ? 3 : 4, id + 2);
      solid.box(mid, y - 0.02, front - DEPTH / 2, w, 0.03, DEPTH, gap ? '#c3cac4' : roofC, { skip: 'u' });
      const lipL = L < y ? 0.05 : 0,
        lipR = R < y ? 0.05 : 0,
        trim = gap ? '#aab5ae' : style === 1 ? '#efe4cd' : '#8f7f6d';
      solid.box(mid + (lipR - lipL) / 2, y - 0.13, front + 0.035, w + lipL + lipR, 0.13, 0.13, trim);
      if (style === 1 && !gap && w > 0.5) solid.box(mid, y - 0.3, front + 0.02, w, 0.06, 0.07, trim);
      solid.box(mid, y, front - DEPTH + 0.06, w, 0.24, 0.1, trim);
      if (L < y) solid.box(x0 + 0.05, y, front - DEPTH / 2 - 0.35, 0.1, 0.17, DEPTH - 0.8, trim);
      if (R < y) solid.box(x1 - 0.05, y, front - DEPTH / 2 - 0.35, 0.1, 0.17, DEPTH - 0.8, trim);
      if (gap) {
        for (let q = x0 + 0.15; q < x1; q += 0.62)
          solid.rod([q, 0, front + 0.16], [q, y + 0.35, front + 0.16], 0.026, '#a98855');
        for (let q = 0.7; q < y + 0.2; q += 0.8)
          solid.rod([x0, q, front + 0.18], [x1, q + 0.04, front + 0.18], 0.022, '#a98855');
        solid.sheet(
          [
            [0, 0],
            [w, 0],
            [w, y * 0.62],
            [0, y * 0.62],
          ],
          x0,
          y * 0.3,
          front + 0.13,
          '#7fb59a',
          -0.35,
        );
        return;
      }
      // balconies and air conditioners, matched to the painted windows
      const size = [
          [0.74, 0.74],
          [0.86, 0.7],
          [0.66, 0.8],
          [0.56, 0.62],
          [0.62, 0.72],
        ][style]!,
        n = Math.floor((w - 0.22) / size[0]!),
        left = (w - n * size[0]!) / 2;
      if (w >= 0.5)
        for (let c = 0; c < n; c++)
          for (let q = 0; q < Math.floor((y - 1.6) / size[1]!); q++) {
            const wx = x0 + left + (c + 0.5) * size[0]!,
              wy = y - 0.3 - (q + 0.5) * size[1]!,
              dk = r();
            if (style === 0 && (c + (gi % 2)) % 2 === 0) {
              const by = wy - 0.36,
                bw = 0.66;
              solid.box(wx, by, front + 0.17, bw, 0.05, 0.34, '#cbb79b');
              solid.box(wx, by + 0.3, front + 0.33, bw, 0.03, 0.03, '#5d4c40');
              solid.box(wx - bw / 2 + 0.015, by + 0.3, front + 0.17, 0.03, 0.03, 0.32, '#5d4c40');
              solid.box(wx + bw / 2 - 0.015, by + 0.3, front + 0.17, 0.03, 0.03, 0.32, '#5d4c40');
              for (let j = 0; j <= 6; j++)
                solid.box(
                  wx - bw / 2 + 0.02 + (j * (bw - 0.04)) / 6,
                  by + 0.05,
                  front + 0.33,
                  0.014,
                  0.26,
                  0.014,
                  '#5d4c40',
                );
              if (dk < 0.32) pots(solid, wx - 0.16, by + 0.05, front + 0.2, 2, r);
              else if (dk < 0.5)
                solid.sheet(
                  [
                    [0, 0],
                    [0.3, 0],
                    [0.3, -0.34],
                    [0, -0.34],
                  ],
                  wx - 0.2,
                  by + 0.34,
                  front + 0.36,
                  CLOTH[((dk * 50) % 8) | 0]!,
                  -0.4,
                );
            } else if (dk < 0.13) {
              solid.box(wx + 0.12, wy - 0.47, front + 0.11, 0.27, 0.17, 0.2, '#e4e6e1');
              solid.box(wx + 0.09, wy - 0.445, front + 0.212, 0.13, 0.12, 0.006, '#59636a');
              solid.box(wx + 0.21, wy - 0.445, front + 0.212, 0.05, 0.12, 0.006, '#aab3b3');
            } else if (dk < 0.3 && style !== 3)
              solid.box(wx, wy + 0.335, front + 0.09, size[0]! * 0.82, 0.03, 0.2, '#a78f78');
          }
      // life on the roof
      if (w > 0.85) {
        const zBack = front - 1.5,
          put = (x: number, kind: number) => {
            switch (kind % 9) {
              case 0:
                tank(solid, x, y, zBack - 0.3, 1.05);
                break;
              case 1:
                if (w > 2.2) washing(solid, x, y, zBack + 0.1, Math.min(2.3, w * 0.55), r);
                else dish(solid, x, y, zBack + 0.2, 1.1);
                break;
              case 2:
                cabin(solid, x, y, zBack - 0.75, Math.min(1.25, w * 0.6), color, r, bulbs);
                break;
              case 3:
                pots(solid, x - 0.4, y, front - 0.95, Math.min(4, Math.floor(w / 0.5)), r);
                break;
              case 4:
                if (w > 1.7) hoarding(solid, x, y, zBack - 0.3, Math.min(1.8, w * 0.7), r, bulbs);
                else aerial(solid, x, y, zBack);
                break;
              case 5:
                solar(solid, x - 0.3, y, zBack);
                break;
              case 6:
                tank(solid, x - 0.4, y, zBack - 0.5, 0.85);
                tank(solid, x + 0.4, y, zBack - 0.4, 0.85);
                break;
              case 7:
                if (w > 1.5) cot(solid, x, y, zBack + 0.2, r);
                else dish(solid, x, y, zBack, 0.9);
                break;
              default:
                pigeonhole(solid, x, y, zBack - 0.1);
                perches.push([x + 0.5, y, front - 0.75]);
            }
          };
        const spots = Math.max(1, Math.min(4, Math.floor(w / 1.75)));
        for (let q = 0; q < spots; q++) put(x0 + (w * (q + 0.5)) / spots + (r() - 0.5) * 0.2, prop++);
        if (r() < 0.35) aerial(solid, x0 + 0.25 + r() * (w - 0.5), y, front - 2.6);
        if (r() < 0.4) perches.push([x0 + 0.3 + r() * (w - 0.6), y, front - 0.12]);
      }
    });
    // shops along the street
    const gw = gx1 - gx0;
    if (opts.street && !gap && gw > 1) {
      const n = Math.max(1, Math.round(gw / 1.7)),
        sw = gw / n;
      for (let i = 0; i < n; i++) {
        const x = gx0 + sw * (i + 0.5),
          z = front + 0.05,
          ac = ['#d3145c', '#00897b', '#f59b1c', '#3f6fd8', '#8a5bd0'][(r() * 5) | 0]!,
          ww = sw - 0.14;
        solid.box(x, 0, z, sw - 0.02, 1.2, 0.12, '#5a4a3f');
        solid.box(x, 0.06, z + 0.07, ww, 0.8, 0.01, ['#ffcf8a', '#ffe0ae', '#ffc27a', '#cfe8e2'][(r() * 4) | 0]!, {
          extra: 0.75,
        });
        for (let q = 0; q < 5; q++)
          solid.box(
            x - ww / 2 + 0.16 + (q * (ww - 0.32)) / 4,
            0.06,
            z + 0.09,
            0.13,
            0.16 + r() * 0.42,
            0.05,
            CLOTH[(r() * 8) | 0]!,
          );
        solid.box(x - ww / 2 + 0.02, 0, z + 0.1, 0.05, 0.92, 0.08, '#4a3b32');
        solid.box(x + ww / 2 - 0.02, 0, z + 0.1, 0.05, 0.92, 0.08, '#4a3b32');
        solid.box(x, 1.02, z + 0.09, ww, 0.24, 0.05, ac, { extra: 0.35 });
        solid.box(x, 1.1, z + 0.12, ww * 0.6, 0.07, 0.01, '#fff7e4', { extra: 0.7 });
        const stripes = Math.max(4, Math.round(ww / 0.19));
        for (let q = 0; q < stripes; q++)
          solid.box(
            x - ww / 2 + (ww * (q + 0.5)) / stripes,
            0.86,
            z + 0.36,
            ww / stripes,
            0.025,
            0.56,
            q % 2 ? '#fff6e6' : ac,
            { tilt: 0.42 },
          );
        bulbs.push([x, 0.55, z + 0.5, 1.15]);
      }
    }
  });
  // festival lights, strung over the days of the sale
  for (const f of festivals) {
    const x0 = Math.max(0, f.a) * W,
      x1 = Math.min(1, f.b) * W;
    if (x1 - x0 < 0.15) continue;
    const top = (x: number) =>
        Math.max(...roofs.filter((s) => s.b * W >= x - 0.05 && s.a * W <= x + 0.05).map((s) => s.y), 1),
      posts = Math.max(2, Math.ceil((x1 - x0) / 1.9) + 1),
      P = Array.from({ length: posts }, (_, i) => {
        const x = x0 + ((x1 - x0) * i) / (posts - 1);
        return [x, top(x) + 1.55] as const;
      });
    P.forEach(([x, y]) => solid.rod([x, top(x), -0.35], [x, y + 0.06, -0.35], 0.03, '#6b4a34'));
    for (let i = 1; i < P.length; i++)
      for (let layer = 0; layer < 2; layer++) {
        const a = P[i - 1]!,
          b = P[i]!,
          n = Math.max(4, Math.round((b[0] - a[0]) / 0.19));
        let prev: [number, number, number] = [a[0], a[1] - layer * 0.28, -0.35];
        for (let q = 1; q <= n; q++) {
          const t = q / n,
            x = a[0] + (b[0] - a[0]) * t,
            y = a[1] + (b[1] - a[1]) * t - layer * 0.28 - 0.34 * (1 - (2 * t - 1) ** 2),
            p: [number, number, number] = [x, y, -0.35];
          solid.rod(prev, p, 0.008, '#3c2a22');
          prev = p;
          if (q < n) {
            const c = ['#ffd257', '#ff6f91', '#5fe0c4', '#ff9a3d'][(q + layer) % 4]!;
            if (layer) solid.ball(x, y - 0.06, -0.35, 0.062, q % 2 ? '#ff9a1f' : '#ffc72e', { sides: 7, extra: 0.35 });
            else {
              solid.ball(x, y - 0.06, -0.35, 0.05, c, { sides: 7, extra: 2.6 });
              if (q % 2) bulbs.push([x, y - 0.06, -0.25, 0.42]);
            }
          }
        }
      }
  }
  // the street: pavement, road, lamps
  if (opts.street) {
    solid.box(W / 2, -0.12, 0.4, W + 6, 0.12, 0.8, '#c0b19d');
    solid.box(W / 2, -0.12, 0.83, W + 6, 0.12, 0.06, '#e6dccb');
    solid.box(W / 2, -0.2, 2.6, W + 6, 0.12, 3.5, '#5a5f63');
    for (let x = 0.4; x < W; x += 1.5) solid.box(x, -0.078, 1.68, 0.6, 0.004, 0.05, '#e6dcc4');
    for (let x = 1.4 + r(); x < W; x += 3.6 + r() * 1.4) {
      solid.rod([x, 0, 0.7], [x, 1.7, 0.7], 0.03, '#3d4a4a');
      solid.rod([x, 1.7, 0.7], [x + 0.32, 1.86, 0.7], 0.022, '#3d4a4a');
      solid.ball(x + 0.34, 1.82, 0.7, 0.065, '#ffe2a0', { extra: 2.4 });
      bulbs.push([x + 0.34, 1.82, 0.85, 0.95]);
    }
  }
  // skyline: four rows, each further into the haze
  [
    [-5.5, 0.02, 5.6],
    [-9, 0.3, 6.5],
    [-14, 0.55, 7.2],
    [-20, 0.76, 7.9],
  ].forEach(([z, haze, high], row) => {
    const w = opts.wide(z!),
      x0 = W / 2 - w / 2 - 1;
    let x = x0;
    while (x < W / 2 + w / 2 + 1) {
      const bw = (0.9 + r() * 1.7) * (1 + row * 0.18),
        scr = high! * (0.62 + r() * 0.38) - row * 0.1,
        h = opts.wide(z!) / W,
        y = 10 - (10 - scr) * h,
        e = haze! + r() * 0.06;
      far.box(x + bw / 2, -20, z!, bw - 0.04, y + 20, 1.6, '#ffffff', { extra: e, skip: 'ub' });
      const k = r();
      if (k < 0.16)
        far.spin(
          x + bw / 2,
          y,
          z!,
          [
            [bw * 0.36, 0],
            [bw * 0.36, 0.18],
            [bw * 0.38, 0.4],
            [bw * 0.3, 0.72],
            [bw * 0.14, 0.95],
            [0.03, 1.05],
            [0.02, 1.5],
            [0, 1.52],
          ],
          '#ffffff',
          { sides: 14, extra: e },
        );
      else if (k < 0.3) {
        far.box(x + bw / 2, y, z!, bw * 0.55, 0.7, 1.1, '#ffffff', { extra: e });
        far.rod([x + bw / 2, y + 0.7, z!], [x + bw / 2, y + 2.1, z!], 0.035, '#ffffff', e);
      } else if (k < 0.46) far.box(x + bw * 0.3, y, z!, bw * 0.35, 0.42, 0.9, '#ffffff', { extra: e });
      else if (k < 0.52 && row > 0) {
        far.rod([x + 0.4, y, z!], [x + 0.4, y + 2.2, z!], 0.06, '#ffffff', e);
        far.rod([x - 0.7, y + 1.95, z!], [x + 2.2, y + 2.05, z!], 0.05, '#ffffff', e);
        far.rod([x + 0.4, y + 2.6, z!], [x + 2.1, y + 2.05, z!], 0.02, '#ffffff', e);
        far.rod([x + 1.7, y + 2.0, z!], [x + 1.7, y + 1.2, z!], 0.02, '#ffffff', e);
      } else if (k < 0.62)
        far.spin(
          x + bw * 0.6,
          y,
          z!,
          [
            [0.3, 0],
            [0.3, 0.42],
            [0.1, 0.55],
            [0, 0.56],
          ],
          '#ffffff',
          { sides: 10, extra: e },
        );
      x += bw + (r() < 0.12 ? 0.5 : 0);
    }
  });
  return { walls, solid, far, bulbs, perches };
}
