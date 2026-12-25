// Sculpts the cat in its three poses, plus its nose and its fish. Run: npm run models
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { v, clamp, smooth, frame, ellipsoid, sphere, limb, blend, hit, slope, finish } from './sculpt.mjs';
const OUT = fileURLToPath(new URL('../../src/web/scene/cat/models/', import.meta.url)),
  GEN = fileURLToPath(new URL('../../src/web/scene/cat/', import.meta.url));
mkdirSync(OUT, { recursive: true });
mkdirSync(GEN, { recursive: true });
const only = process.argv[2];
const both = (fn) => [-1, 1].flatMap(fn),
  D = Math.PI / 180;

// ---- the head, shared by every pose. Its own space: 0,0,0 is the middle, +z looks out.
const EYE = { x: 0.262, y: 0.015, z: 0.342, r: 0.2 };
const headShapes = () => [
  { d: ellipsoid([0, 0.02, 0], [0.665, 0.545, 0.53]), k: 0, fur: 0.085 },
  { d: ellipsoid([0, 0.2, 0.02], [0.5, 0.4, 0.45]), k: 0.12, fur: 0.07 }, // forehead
  ...both((s) => [
    { d: ellipsoid([s * 0.36, -0.17, 0.16], [0.31, 0.255, 0.3]), k: 0.12, fur: 0.15 }, // cheek
    { d: ellipsoid([s * 0.105, -0.205, 0.5], [0.142, 0.112, 0.135]), k: 0.07, fur: 0.035, white: 1, points: 1 }, // whisker pads
  ]),
  { d: ellipsoid([0, -0.31, 0.43], [0.12, 0.085, 0.12]), k: 0.07, fur: 0.045, white: 1 }, // chin
  { d: ellipsoid([0, -0.03, 0.44], [0.125, 0.2, 0.12]), k: 0.11, fur: 0.035, points: 1 }, // bridge of the nose
];
const headFlow = (p) => {
  const from = [0, -0.07, 0.62];
  const q = v.sub(p, from);
  return [q[0], q[1] * 0.75 - 0.05, q[2]];
};
const EAR = { x: 0.385, y: 0.36, z: -0.02 };
const earShapes = (s) => {
  const base = [s * EAR.x, EAR.y, EAR.z],
    tip = [s * 0.56, 0.91, -0.03];
  const f = frame(base, [0, 0, -s * 17 * D]);
  const at = (p) => f.out([s * p[0], p[1], p[2]]);
  return [
    {
      d: (p) => {
        const q = f.into(p),
          t = clamp(q[1] / 0.56),
          w = 0.262 * (1 - t) ** 0.8 + 0.035,
          th = 0.1 * (1 - t) + 0.062;
        const x = q[0] / w,
          z = (q[2] + 0.15 * (x * x)) / th;
        const side = (Math.hypot(x, z) - 1) * Math.min(w, th) * 0.8;
        const top = q[1] - 0.555,
          bot = -0.12 - q[1];
        return Math.max(side, top, bot);
      },
      k: 0.07,
      fur: 0.045,
      flow: (p) => v.sub(tip, p),
      ear: s,
      points: 1,
    },
    {
      cut: true,
      k: 0.05,
      d: (p) => {
        const q = f.into(p),
          t = clamp((q[1] + 0.02) / 0.46),
          w = 0.17 * (1 - t) ** 0.85 + 0.008;
        const x = q[0] / w;
        const z = (q[2] - 0.128 + 0.11 * (x * x)) / 0.105;
        return Math.max((Math.hypot(x, z) - 1) * Math.min(w, 0.105) * 0.8, q[1] - 0.47, 0.0 - q[1]);
      },
    },
  ].map((o) => ({ ...o, at }));
};
const inEar = (p) => {
  for (const s of [-1, 1]) {
    const f = frame([s * EAR.x, EAR.y, EAR.z], [0, 0, -s * 17 * D]),
      q = f.into(p);
    const t = clamp(q[1] / 0.5),
      w = 0.2 * (1 - t) + 0.02;
    if (q[1] > 0.05 && q[1] < 0.5 && Math.abs(q[0]) < w * 1.15 && q[2] > -0.03)
      return (
        smooth(w * 1.15, w * 0.8, Math.abs(q[0])) *
        smooth(0.06, 0.17, q[1]) *
        smooth(0.5, 0.43, q[1]) *
        smooth(-0.045, -0.005, q[2])
      );
  }
  return 0;
};

/** Puts the head at a place and angle, tied to the bones head, earL and earR. */
function headAt(pos, rot) {
  const f = frame(pos, rot),
    wrap = (s) => ({
      ...s,
      d: (p) => s.d(f.into(p)),
      flow: s.flow ? (p) => f.dir(s.flow(f.into(p))) : (p) => f.dir(headFlow(f.into(p))),
    });
  const shapes = [
    ...headShapes().map((s) => ({ ...wrap(s), bone: 'head' })),
    ...both((s) =>
      earShapes(s).map((e) => ({
        ...wrap(e),
        bone: s < 0 ? 'earL' : 'earR',
        bones: (p) => {
          const q = f.into(p),
            t = smooth(0.34, 0.56, q[1]);
          return [
            ['head', 1 - t],
            [s < 0 ? 'earL' : 'earR', t],
          ];
        },
      })),
    ),
    ...both((s) => [{ cut: true, k: 0.05, d: (p) => sphere([s * EYE.x, EYE.y, EYE.z], EYE.r * 1.0)(f.into(p)) }]),
  ];
  const marks = (p) => {
    const q = f.into(p);
    if (v.len(q) > 1.15) return {};
    const r = Math.hypot(q[0], q[1] + 0.2),
      front = smooth(0.0, 0.3, q[2]);
    const blaze = smooth(0.13, 0.05, Math.abs(q[0])) * smooth(0.4, 0.1, q[1]) * front;
    return {
      white: Math.max(front * smooth(0.36, 0.2, r), blaze) + smooth(-0.22, -0.36, q[1]) * 0.9,
      a: smooth(0.62, 0.36, v.len(v.sub(q, [-0.45, 0.3, 0.12]))) + smooth(0.3, 0.42, q[1]) * smooth(-0.1, -0.25, q[0]),
      b: smooth(0.6, 0.34, v.len(v.sub(q, [0.46, 0.34, 0.02]))) + smooth(0.3, 0.42, q[1]) * smooth(0.1, 0.25, q[0]),
      pink: inEar(q) * 1.0,
      points: front * smooth(0.52, 0.24, Math.hypot(q[0], q[1] + 0.05)),
      wet: 0,
    };
  };
  // short fur on the face, longer towards the cheeks, bare rims round the eyes
  const quiet = (p) => {
    const q = f.into(p);
    if (v.len(q) > 1.15) return 1;
    const eye = Math.min(...[-1, 1].map((s) => v.len(v.sub(q, [s * EYE.x, EYE.y, EYE.z])) - EYE.r));
    return (
      (0.35 + 0.65 * smooth(0.1, 0.62, v.len(v.sub(q, [0, -0.1, 0.55])))) *
      (0.18 + 0.82 * smooth(0.0, 0.13, eye)) *
      (1 - 0.55 * inEar(q))
    );
  };
  // the M on a tabby's forehead, then bars that run back over the skull
  const stripe = (p) => {
    const q = f.into(p);
    return 2 + (q[1] > 0.1 ? Math.abs(q[0]) * 7.5 + q[2] * -0.6 : (q[1] + Math.abs(q[0]) * 0.55) * 7 + 1.2);
  };
  return { f, shapes, marks, quiet, stripe };
}
const bone = (name, parent, at, rot) => ({ name, parent, at, ...(rot && { rot }) });
const down = () => [0, -1, -0.25];
/** A chain of rounded pieces along points, with bones that hand over smoothly. */
const chain = (pts, r, names, extra) => {
  const segs = pts
    .slice(1)
    .map((b, i) => ({ a: pts[i], b, r1: r(i / (pts.length - 1)), r2: r((i + 1) / (pts.length - 1)) }));
  const along = (p) => {
    let best = [1e9, 0];
    segs.forEach((s, i) => {
      const ab = v.sub(s.b, s.a),
        t = clamp(v.dot(v.sub(p, s.a), ab) / v.dot(ab, ab)),
        d = v.len(v.sub(p, v.mix(s.a, s.b, t)));
      if (d < best[0]) best = [d, i + t];
    });
    return best[1] / segs.length;
  };
  return {
    along,
    shapes: segs.map((s, i) => ({
      d: limb(s.a, s.b, s.r1, s.r2),
      k: 0.05,
      flow: () => v.sub(s.b, s.a),
      bone: names[Math.min(names.length - 1, Math.floor((i / segs.length) * names.length))],
      bones: (p) => {
        const x = clamp(along(p) * names.length - 0.5, 0, names.length - 1),
          i0 = Math.floor(x),
          t = smooth(0, 1, x - i0);
        return [
          [names[i0], 1 - t],
          [names[Math.min(names.length - 1, i0 + 1)], t],
        ];
      },
      ...extra(i / segs.length),
    })),
  };
};
const spline = (P, n) =>
  Array.from({ length: n + 1 }, (_, k) => {
    const t = (k / n) * (P.length - 1),
      i = Math.min(P.length - 2, Math.floor(t)),
      u = t - i,
      g = (j) => P[clamp(j, 0, P.length - 1)];
    const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
    return [0, 1, 2].map(
      (x) =>
        0.5 *
        (2 * b[x] +
          (c[x] - a[x]) * u +
          (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * u * u +
          (3 * b[x] - a[x] - 3 * c[x] + d[x]) * u ** 3),
    );
  });
const TAIL = ['tail0', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5'];
const tailBones = (pts, parent) =>
  TAIL.map((n, i) => bone(n, i ? TAIL[i - 1] : parent, pts[Math.round((i / TAIL.length) * (pts.length - 1))]));
const paw = (c, boneName, yaw = 0, s = 1) => {
  const f = frame(c, [0, yaw, 0]),
    o = (p) => f.out(v.mul(p, s));
  const base = { bone: boneName, fur: 0.032, white: 1, points: 1, flow: () => f.dir([0, -0.3, 1]) };
  return [
    { ...base, d: ellipsoid(o([0, 0.0, 0]), v.mul([0.148, 0.098, 0.2], s), [0, yaw, 0]), k: 0.07 },
    ...[-0.105, -0.037, 0.037, 0.105].map((x) => ({
      ...base,
      d: ellipsoid(o([x, -0.008 - Math.abs(x) * 0.12, 0.165 - x * x * 5]), v.mul([0.047, 0.066, 0.075], s), [
        0,
        yaw,
        0,
      ]),
      k: 0.022,
    })),
  ];
};

/** Each front leg: shoulder, elbow and wrist. */
const ARMS = [
  ['armL', 'armL2', 'pawL'],
  ['armR', 'armR2', 'pawR'],
];
// ---- sitting: home page, "Buy it", "Not here", "Can't say yet"
function sit() {
  const head = headAt([0, 1.62, 0.16], [2 * D, 0, 0]);
  const tail = spline(
    [
      [0.12, 0.2, -0.55],
      [0.55, 0.13, -0.62],
      [0.95, 0.15, -0.35],
      [1.06, 0.2, 0.08],
      [0.98, 0.34, 0.42],
      [0.86, 0.56, 0.52],
    ],
    16,
  );
  const t = chain(
    tail,
    (x) => 0.112 + 0.05 * Math.sin(x * Math.PI * 0.9) - 0.028 * smooth(0.8, 1, x),
    TAIL,
    (x) => ({ fur: 0.15, b: x > 0.3 ? 1 : 0.5, white: 0, points: 1 }),
  );
  const parts = [
    { d: ellipsoid([0, 0.5, -0.2], [0.57, 0.52, 0.52]), k: 0, bone: 'hips', fur: 0.12, flow: down },
    { d: ellipsoid([0, 0.93, 0.02], [0.41, 0.46, 0.37]), k: 0.2, bone: 'chest', fur: 0.13, flow: down },
    { d: ellipsoid([0, 1.2, 0.08], [0.34, 0.25, 0.3]), k: 0.14, bone: 'chest', fur: 0.14, flow: down },
    {
      d: ellipsoid([0, 0.98, 0.27], [0.27, 0.32, 0.19]),
      k: 0.12,
      bone: 'chest',
      fur: 0.21,
      white: 1,
      flow: () => [0, -1, 0.35],
    }, // ruff
    ...both((s) => [
      {
        d: ellipsoid([s * 0.44, 0.36, 0.02], [0.25, 0.34, 0.42], [0, s * -8 * D, 0]),
        k: 0.09,
        bone: 'hips',
        fur: 0.1,
        flow: down,
      },
      {
        d: limb([s * 0.24, 0.84, 0.2], [s * 0.205, 0.14, 0.4], 0.155, 0.112),
        k: 0.08,
        fur: 0.065,
        flow: () => [0, -1, 0],
        bone: s < 0 ? 'armL' : 'armR',
        bones: (p) => {
          const u = smooth(0.95, 0.62, p[1]),
            [arm, fore, paw] = ARMS[s < 0 ? 0 : 1],
            below = smooth(0.6, 0.38, p[1]),
            end = smooth(0.25, 0.13, p[1]);
          return [
            ['chest', 1 - u],
            [arm, u * (1 - below)],
            [fore, below * (1 - end)],
            [paw, end],
          ];
        },
        points: 0.4,
        apart: s > 0,
      },
      ...paw([s * 0.205, 0.088, 0.5], ARMS[s < 0 ? 0 : 1][2], s * 4 * D).map((x) => ({ ...x, apart: s > 0 })), // this one waves
      ...paw([s * 0.53, 0.082, 0.42], 'hips', s * 16 * D, 0.98),
    ]),
    ...t.shapes,
    ...head.shapes,
  ];
  const marks = (p) => {
    const h = head.marks(p);
    return {
      ...h,
      white:
        (h.white ?? 0) +
        smooth(0.32, 0.12, p[1]) * smooth(0.1, 0.3, p[2]) * smooth(0.8, 0.6, Math.abs(p[0])) +
        smooth(1.3, 1.05, p[1]) * smooth(0.18, 0.32, p[2]) * smooth(0.28, 0.16, Math.abs(p[0])),
      a: (h.a ?? 0) + smooth(0.55, 0.3, v.len(v.sub(p, [0.5, 0.62, -0.1]))),
      b:
        (h.b ?? 0) +
        smooth(0.52, 0.28, v.len(v.sub(p, [-0.5, 0.42, -0.1]))) +
        smooth(0.45, 0.25, v.len(v.sub(p, [0.1, 1.0, -0.4]))),
    };
  };
  return finish(OUT + 'sit.bin', parts, {
    lo: [-0.95, -0.12, -1.0],
    hi: [1.4, 2.75, 1.0],
    h: 0.039,
    marks,
    quiet: head.quiet,
    stripe: (p, w, solid) => {
      const hw = solid.reduce((a, s, i) => a + (['head', 'earL', 'earR'].includes(s.bone) ? w[i] : 0), 0),
        tw = solid.reduce((a, s, i) => a + (s.bone.startsWith('tail') ? w[i] : 0), 0);
      return head.stripe(p) * hw + t.along(p) * 9 * tw + (p[1] * 6.2 + Math.abs(p[0]) * 1.2) * (1 - hw - tw);
    },
    bones: [
      bone('root', null, [0, 0, 0]),
      bone('hips', 'root', [0, 0.35, -0.2]),
      bone('chest', 'hips', [0, 0.75, -0.05]),
      bone('head', 'chest', head.f.pos, head.f.rot),
      bone('earL', 'head', head.f.out([-0.42, 0.45, -0.02])),
      bone('earR', 'head', head.f.out([0.42, 0.45, -0.02])),
      ...[-1, 1].flatMap((s, i) => [
        bone(ARMS[i][0], 'chest', [s * 0.24, 0.84, 0.2]),
        bone(ARMS[i][1], ARMS[i][0], [s * 0.223, 0.49, 0.3]),
        bone(ARMS[i][2], ARMS[i][1], [s * 0.208, 0.19, 0.385]),
      ]),
      ...tailBones(tail, 'hips'),
    ],
  });
}

// ---- asleep, curled up: "Wait"
function sleep() {
  const head = headAt([-0.4, 0.47, 0.42], [16 * D, -14 * D, 9 * D]);
  const tail = spline(
    [
      [0.98, 0.2, -0.25],
      [1.12, 0.17, 0.2],
      [0.94, 0.15, 0.6],
      [0.52, 0.14, 0.86],
      [0.12, 0.14, 0.98],
      [-0.18, 0.13, 1.06],
    ],
    16,
  );
  const t = chain(
    tail,
    (x) => 0.115 + 0.045 * Math.sin(x * Math.PI * 0.9) - 0.03 * smooth(0.8, 1, x),
    TAIL,
    (x) => ({ fur: 0.15, b: x > 0.3 ? 1 : 0.5, points: 1 }),
  );
  const back = (p) => [p[0] * 0.3 + 0.8, -0.5, -0.1];
  const parts = [
    { d: ellipsoid([0.12, 0.42, -0.2], [0.86, 0.42, 0.56]), k: 0, bone: 'belly', fur: 0.13, flow: back },
    { d: ellipsoid([-0.28, 0.44, -0.22], [0.52, 0.42, 0.5]), k: 0.12, bone: 'belly', fur: 0.13, flow: back },
    { d: ellipsoid([0.66, 0.38, 0.08], [0.42, 0.38, 0.46]), k: 0.1, bone: 'hips', fur: 0.115, flow: back },
    {
      d: ellipsoid([-0.42, 0.26, 0.28], [0.42, 0.25, 0.36]),
      k: 0.12,
      bone: 'belly',
      fur: 0.16,
      white: 1,
      flow: () => [0, -0.4, 1],
    },
    {
      d: limb([-0.8, 0.16, 0.25], [-0.62, 0.1, 0.78], 0.14, 0.105),
      k: 0.08,
      bone: 'root',
      fur: 0.055,
      flow: () => [0.2, 0, 1],
    },
    ...paw([-0.6, 0.085, 0.9], 'root', 12 * D),
    {
      d: limb([-0.2, 0.14, 0.4], [-0.27, 0.1, 0.84], 0.13, 0.105),
      k: 0.08,
      bone: 'root',
      fur: 0.055,
      flow: () => [0, 0, 1],
    },
    ...paw([-0.28, 0.085, 0.93], 'root', -6 * D),
    {
      d: limb([0.72, 0.13, 0.3], [0.42, 0.09, 0.62], 0.14, 0.1),
      k: 0.08,
      bone: 'root',
      fur: 0.05,
      flow: () => [-1, 0, 0.6],
    },
    ...paw([0.33, 0.085, 0.67], 'root', -58 * D, 0.95),
    ...t.shapes,
    ...head.shapes,
  ];
  const marks = (p) => {
    const h = head.marks(p);
    return {
      ...h,
      white: (h.white ?? 0) + smooth(0.3, 0.12, p[1]) * smooth(0.2, 0.4, p[2]),
      a: (h.a ?? 0) + smooth(0.55, 0.3, v.len(v.sub(p, [0.15, 0.75, -0.1]))),
      b: (h.b ?? 0) + smooth(0.55, 0.3, v.len(v.sub(p, [0.85, 0.5, 0]))),
    };
  };
  const solid = parts.filter((x) => !x.cut),
    part = (w, t) => solid.reduce((a, s, i) => a + (t(s.bone) ? w[i] : 0), 0);
  return finish(OUT + 'sleep.bin', parts, {
    lo: [-1.35, -0.12, -1.0],
    hi: [1.5, 1.7, 1.35],
    h: 0.04,
    marks,
    quiet: head.quiet,
    stripe: (p, w) => {
      const hw = part(w, (b) => /head|ear/.test(b)),
        tw = part(w, (b) => b.startsWith('tail'));
      return head.stripe(p) * hw + t.along(p) * 9 * tw + (p[0] * 5.4 + p[1] * 1.2 + 6) * (1 - hw - tw);
    },
    bones: [
      bone('root', null, [0, 0, 0]),
      bone('belly', 'root', [0.1, 0.2, -0.2]),
      bone('hips', 'root', [0.6, 0.2, 0]),
      bone('head', 'root', head.f.pos, head.f.rot),
      bone('earL', 'head', head.f.out([-0.42, 0.45, -0.02])),
      bone('earR', 'head', head.f.out([0.42, 0.45, -0.02])),
      ...tailBones(tail, 'hips'),
    ],
  });
}

// ---- on its feet: the roofs and the game. Looks towards +z.
function walk() {
  const head = headAt([0, 1.42, 0.86], [4 * D, 0, 0]);
  const tail = spline(
    [
      [0, 0.98, -0.72],
      [0, 1.08, -1.02],
      [0, 1.36, -1.2],
      [0, 1.68, -1.22],
      [0, 1.95, -1.12],
      [0, 2.08, -0.95],
    ],
    16,
  );
  const t = chain(
    tail,
    (x) => 0.1 + 0.035 * Math.sin(x * Math.PI * 0.9) - 0.025 * smooth(0.8, 1, x),
    TAIL,
    (x) => ({ fur: 0.13, b: x > 0.3 ? 1 : 0.4, points: 1 }),
  );
  const back = () => [0, -0.35, -1];
  const leg = (s, z, hind) => {
    const n = `${hind ? 'hind' : 'fore'}${s < 0 ? 'L' : 'R'}`,
      x = s * 0.21,
      knee = hind ? [x * 1.05, 0.5, z + 0.05] : [x, 0.46, z - 0.03],
      hipY = 0.82,
      foot = [x, 0.13, z + (hind ? -0.04 : 0.02)];
    const b = (p) => {
      const up = smooth(0.95, 0.7, p[1]),
        lo = smooth(0.56, 0.4, p[1]);
      return [
        [hind ? 'hips' : 'chest', 1 - up],
        [n, up * (1 - lo)],
        [n + '2', up * lo],
      ];
    };
    return {
      bones: [bone(n, hind ? 'hips' : 'chest', [x, hipY, z]), bone(n + '2', n, knee)],
      shapes: [
        {
          d: hind ? ellipsoid([x * 1.15, 0.78, z + 0.02], [0.17, 0.28, 0.25]) : limb([x, hipY, z], knee, 0.165, 0.118),
          k: 0.1,
          fur: 0.075,
          flow: () => [0, -1, -0.2],
          bone: n,
          bones: b,
        },
        {
          d: limb(knee, foot, 0.12, 0.092),
          k: 0.07,
          fur: 0.055,
          flow: () => [0, -1, 0],
          bone: n + '2',
          bones: b,
          points: 0.5,
        },
        ...paw([foot[0], 0.085, foot[2] + 0.075], n + '2', 0, 0.86),
      ],
    };
  };
  const legs = both((s) => [leg(s, 0.42, false), leg(s, -0.52, true)]);
  const parts = [
    {
      d: ellipsoid([0, 0.93, -0.05], [0.35, 0.33, 0.62]),
      k: 0,
      bone: 'chest',
      bones: (p) => {
        const u = smooth(0.2, -0.3, p[2]);
        return [
          ['chest', 1 - u],
          ['hips', u],
        ];
      },
      fur: 0.11,
      flow: back,
    },
    { d: ellipsoid([0, 0.95, 0.42], [0.34, 0.36, 0.33]), k: 0.12, bone: 'chest', fur: 0.12, flow: back },
    { d: ellipsoid([0, 0.96, -0.46], [0.35, 0.34, 0.33]), k: 0.12, bone: 'hips', fur: 0.11, flow: back },
    {
      d: limb([0, 1.05, 0.55], [0, 1.28, 0.78], 0.27, 0.24),
      k: 0.12,
      bone: 'chest',
      bones: (p) => {
        const u = smooth(0.6, 0.9, p[2]);
        return [
          ['chest', 1 - u],
          ['head', u],
        ];
      },
      fur: 0.13,
      flow: back,
    },
    {
      d: ellipsoid([0, 0.93, 0.68], [0.2, 0.26, 0.14]),
      k: 0.1,
      bone: 'chest',
      fur: 0.19,
      white: 1,
      flow: () => [0, -1, 0.2],
    },
    ...legs.flatMap((l) => l.shapes),
    ...t.shapes,
    ...head.shapes,
  ];
  const marks = (p) => {
    const h = head.marks(p);
    return {
      ...h,
      white: (h.white ?? 0) + smooth(0.7, 0.58, p[1]) * 0.6 + smooth(0.32, 0.18, p[1]),
      a:
        (h.a ?? 0) +
        smooth(0.5, 0.28, v.len(v.sub(p, [0.2, 1.2, -0.05]))) +
        smooth(0.4, 0.2, v.len(v.sub(p, [-0.35, 0.95, -0.5]))),
      b:
        (h.b ?? 0) +
        smooth(0.5, 0.28, v.len(v.sub(p, [0.1, 1.2, -0.62]))) +
        smooth(0.4, 0.2, v.len(v.sub(p, [-0.3, 1.05, 0.35]))),
    };
  };
  const solid = parts.filter((x) => !x.cut),
    part = (w, t) => solid.reduce((a, s, i) => a + (t(s.bone) ? w[i] : 0), 0);
  return finish(OUT + 'walk.bin', parts, {
    lo: [-0.95, -0.12, -1.5],
    hi: [0.95, 2.6, 1.7],
    h: 0.041,
    marks,
    quiet: head.quiet,
    stripe: (p, w) => {
      const hw = part(w, (b) => /head|ear/.test(b)),
        tw = part(w, (b) => b.startsWith('tail'));
      return head.stripe(p) * hw + t.along(p) * 9 * tw + (p[2] * 5.8 + 8 + Math.abs(p[0])) * (1 - hw - tw);
    },
    bones: [
      bone('root', null, [0, 0, 0]),
      bone('hips', 'root', [0, 0.92, -0.4]),
      bone('chest', 'root', [0, 0.92, 0.3]),
      bone('head', 'chest', head.f.pos, head.f.rot),
      bone('earL', 'head', head.f.out([-0.42, 0.45, -0.02])),
      bone('earR', 'head', head.f.out([0.42, 0.45, -0.02])),
      ...legs.flatMap((l) => l.bones),
      ...tailBones(tail, 'hips'),
    ],
  });
}

// ---- small smooth things without fur
function nose() {
  const w = [bone('root', null, [0, 0, 0])];
  const p = [
    { d: ellipsoid([0, 0.022, 0], [0.078, 0.036, 0.046]), k: 0 },
    ...both((s) => [{ d: ellipsoid([s * 0.043, 0.018, 0.0], [0.04, 0.034, 0.04]), k: 0.03 }]),
    { d: ellipsoid([0, -0.022, 0.006], [0.036, 0.034, 0.036]), k: 0.035 },
    ...both((s) => [
      { cut: true, k: 0.014, d: ellipsoid([s * 0.04, -0.006, 0.047], [0.015, 0.011, 0.02], [0, 0, s * 26 * D]) },
    ]),
  ];
  finish(
    OUT + 'nose.bin',
    p.map((x) => ({ bone: 'root', fur: 0, ...x })),
    { lo: [-0.12, -0.09, -0.08], hi: [0.12, 0.09, 0.09], h: 0.0075, bones: w },
  );
}
function fish() {
  const w = [bone('root', null, [0, 0, 0]), bone('tail', 'root', [0.24, 0, 0])];
  const fin = (c, r, rot) => ellipsoid(c, r, rot);
  const p = [
    { d: ellipsoid([-0.06, 0, 0], [0.33, 0.155, 0.1]), k: 0, bone: 'root' },
    {
      d: limb([0.05, 0, 0], [0.32, 0, 0], 0.1, 0.035),
      k: 0.09,
      bone: 'tail',
      bones: (q) => {
        const t = smooth(0.1, 0.32, q[0]);
        return [
          ['root', 1 - t],
          ['tail', t],
        ];
      },
    },
    ...both((s) => [
      { d: fin([0.42, s * 0.085, 0], [0.13, 0.05, 0.02], [0, 0, s * 34 * D]), k: 0.03, bone: 'tail', a: 1 },
    ]),
    { d: fin([-0.02, 0.165, 0], [0.13, 0.06, 0.02], [0, 0, -14 * D]), k: 0.04, bone: 'root', a: 1 },
    { d: fin([0.02, -0.15, 0], [0.08, 0.05, 0.02], [0, 0, 24 * D]), k: 0.03, bone: 'root', a: 1 },
    ...both((s) => [
      { d: fin([-0.08, -0.045, s * 0.1], [0.07, 0.036, 0.016], [0, s * 28 * D, 20 * D]), k: 0.02, bone: 'root', a: 1 },
    ]),
    { cut: true, k: 0.012, d: ellipsoid([-0.4, -0.03, 0], [0.05, 0.012, 0.06], [0, 0, 12 * D]) },
  ];
  finish(
    OUT + 'fish.bin',
    p.map((x) => ({ fur: 0, ...x })),
    {
      lo: [-0.46, -0.28, -0.2],
      hi: [0.6, 0.28, 0.2],
      h: 0.0165,
      bones: w,
      marks: (q) => ({ white: smooth(0.02, -0.09, q[1]) }),
    },
  );
}

// ---- where things sit on the face, measured on the finished surface
function face() {
  const f = blend([...headShapes()]),
    on = (x, y, off = 0.01) => {
      const p = hit(f, [x, y, 1.4], [0, 0, -1]),
        n = slope(f, p);
      return v.add(p, v.mul(n, off)).map((c) => +c.toFixed(4));
    };
  const arc = (s) =>
    Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      return on(s * (0.004 + 0.125 * t), -0.232 - 0.034 * Math.sin(t * Math.PI * 0.92) + 0.012 * t, 0.012);
    });
  const data = {
    eye: EYE,
    nose: on(0, -0.115, 0.012),
    lip: [0, 1, 2, 3].map((i) => on(0, -0.15 - i * 0.028, 0.012)),
    mouth: [arc(-1), arc(1)],
    mouthOpen: on(0, -0.275, 0.0),
    whiskers: both((s) =>
      [
        [0.13, -0.165],
        [0.155, -0.205],
        [0.135, -0.245],
        [0.1, -0.185],
      ].map(([x, y]) => [s, ...on(s * x, y, 0)]),
    ),
    brows: both((s) =>
      [
        [0.2, 0.27],
        [0.245, 0.285],
      ].map(([x, y]) => [s, ...on(s * x, y, 0)]),
    ),
    dots: both((s) =>
      [
        [0.09, -0.18],
        [0.125, -0.2],
        [0.085, -0.225],
        [0.12, -0.235],
        [0.155, -0.18],
      ].map(([x, y]) => on(s * x, y, 0.016)),
    ),
  };
  writeFileSync(GEN + 'face.json', JSON.stringify(data));
  console.log('face.json');
}
const all = { sit, sleep, walk, nose, fish, face };
for (const [k, fn] of Object.entries(all)) if (!only || only.split(',').includes(k)) fn();
