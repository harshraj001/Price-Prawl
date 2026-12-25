// A small sculpting kit. Shapes are signed distance functions blended together like clay,
// then turned into a mesh that knows its own bones, fur, shading and markings.
import { gzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

export const v = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Rigid placement: turn by x, then y, then z (radians), then move. */
export function frame(pos = [0, 0, 0], rot = [0, 0, 0]) {
  const [a, b, c] = rot,
    ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b),
    cc = Math.cos(c),
    sc = Math.sin(c);
  const m = [
    cc * cb,
    cc * sb * sa - sc * ca,
    cc * sb * ca + sc * sa,
    sc * cb,
    sc * sb * sa + cc * ca,
    sc * sb * ca - cc * sa,
    -sb,
    cb * sa,
    cb * ca,
  ];
  const dir = (p) => [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2],
    m[3] * p[0] + m[4] * p[1] + m[5] * p[2],
    m[6] * p[0] + m[7] * p[1] + m[8] * p[2],
  ];
  const undir = (p) => [
    m[0] * p[0] + m[3] * p[1] + m[6] * p[2],
    m[1] * p[0] + m[4] * p[1] + m[7] * p[2],
    m[2] * p[0] + m[5] * p[1] + m[8] * p[2],
  ];
  return { pos, rot, dir, undir, out: (p) => v.add(dir(p), pos), into: (p) => undir(v.sub(p, pos)) };
}

// ---- shapes. Every shape takes a point and returns how far outside it the point is.
export const ellipsoid = (c, r, rot) => {
  const f = rot && frame(c, rot);
  return (p) => {
    const q = f ? f.into(p) : v.sub(p, c),
      a = [q[0] / r[0], q[1] / r[1], q[2] / r[2]],
      k0 = v.len(a);
    if (k0 < 1e-6) return -Math.min(...r);
    return (k0 * (k0 - 1)) / v.len([a[0] / r[0], a[1] / r[1], a[2] / r[2]]);
  };
};
export const sphere = (c, r) => (p) => v.len(v.sub(p, c)) - r;
/** A capsule whose two ends can have different sizes. */
export const limb = (a, b, r1, r2) => {
  const ba = v.sub(b, a),
    l2 = v.dot(ba, ba),
    rr = r1 - r2,
    a2 = l2 - rr * rr,
    il2 = 1 / l2;
  return (p) => {
    const pa = v.sub(p, a),
      y = v.dot(pa, ba),
      z = y - l2,
      w = v.sub(v.mul(pa, l2), v.mul(ba, y)),
      x2 = v.dot(w, w),
      y2 = y * y * l2,
      z2 = z * z * l2,
      k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  };
};
const smin = (a, b, k) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * h * k) / 6;
};
const smax = (a, b, k) => -smin(-a, -b, k);

/** parts: { d, k, bone, cut, fur, flow(p), white, a, b, pink, points } */
export const blend = (parts) => (p) => {
  let d = 1e3;
  for (const s of parts) d = s.cut ? smax(d, -s.d(p), s.k ?? 0.03) : smin(d, s.d(p), s.k ?? 0.08);
  return d;
};
export const slope = (f, p, e = 0.004) =>
  v.norm([
    f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
    f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
    f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e]),
  ]);
/** Walk from a point along a direction until the surface is hit. */
export const hit = (f, from, dir) => {
  let t = 0;
  for (let i = 0; i < 200; i++) {
    const d = f(v.add(from, v.mul(dir, t)));
    if (d < 5e-4) break;
    t += d * 0.7;
    if (t > 6) return null;
  }
  return v.add(from, v.mul(dir, t));
};

/** Naive surface nets: smoother than marching cubes and with evenly sized triangles. */
export function mesh(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1),
    at = (x, y, z) => x + n[0] * (y + n[1] * z);
  const g = new Float32Array(n[0] * n[1] * n[2]);
  for (let z = 0; z < n[2]; z++)
    for (let y = 0; y < n[1]; y++)
      for (let x = 0; x < n[0]; x++) g[at(x, y, z)] = f([lo[0] + x * h, lo[1] + y * h, lo[2] + z * h]);
  const id = new Int32Array(g.length).fill(-1),
    pos = [],
    tri = [];
  const C = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
      [0, 0, 1],
      [1, 0, 1],
      [0, 1, 1],
      [1, 1, 1],
    ],
    E = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
  for (let z = 0; z < n[2] - 1; z++)
    for (let y = 0; y < n[1] - 1; y++)
      for (let x = 0; x < n[0] - 1; x++) {
        const c = C.map((o) => g[at(x + o[0], y + o[1], z + o[2])]);
        let s = [0, 0, 0],
          k = 0;
        for (const [a, b] of E)
          if (c[a] < 0 !== c[b] < 0) {
            const t = c[a] / (c[a] - c[b]);
            s = v.add(s, v.mix(C[a], C[b], t));
            k++;
          }
        if (k) {
          id[at(x, y, z)] = pos.length;
          pos.push([lo[0] + (x + s[0] / k) * h, lo[1] + (y + s[1] / k) * h, lo[2] + (z + s[2] / k) * h]);
        }
      }
  const quad = (a, b, c, d, flip) => {
    if (Math.min(a, b, c, d) < 0) return;
    if (flip) tri.push(a, c, b, a, d, c);
    else tri.push(a, b, c, a, c, d);
  };
  for (let z = 1; z < n[2] - 1; z++)
    for (let y = 1; y < n[1] - 1; y++)
      for (let x = 1; x < n[0] - 1; x++) {
        const s = g[at(x, y, z)] < 0;
        if (s !== g[at(x + 1, y, z)] < 0)
          quad(id[at(x, y - 1, z - 1)], id[at(x, y, z - 1)], id[at(x, y, z)], id[at(x, y - 1, z)], !s);
        if (s !== g[at(x, y + 1, z)] < 0)
          quad(id[at(x - 1, y, z - 1)], id[at(x - 1, y, z)], id[at(x, y, z)], id[at(x, y, z - 1)], !s);
        if (s !== g[at(x, y, z + 1)] < 0)
          quad(id[at(x - 1, y - 1, z)], id[at(x, y - 1, z)], id[at(x, y, z)], id[at(x - 1, y, z)], !s);
      }
  for (const p of pos)
    for (let i = 0; i < 3; i++) {
      const d = f(p),
        g2 = slope(f, p, h * 0.2);
      p[0] -= g2[0] * d;
      p[1] -= g2[1] * d;
      p[2] -= g2[2] * d;
    }
  return { pos, tri };
}
/** How enclosed a point is, from the distance field itself. 1 = open, 0 = deep in a crease. */
export const openness = (f, p, nrm, reach = 0.32) => {
  let o = 0,
    w = 1;
  for (let i = 1; i <= 6; i++) {
    const t = (reach * i) / 6;
    o += w * Math.max(0, t - f(v.add(p, v.mul(nrm, t))));
    w *= 0.72;
  }
  return clamp(1 - (o / reach) * 1.15);
};

/**
 * Writes a mesh. Layout (little endian, gzipped): uint32 length of the JSON, the JSON, then per vertex
 * int16 x,y,z,stripe · int8 normal + uint8 fur · int8 comb + uint8 openness · uint8 white,a,b,pink · uint8 points,wet,0,0 · uint8 bones×4 · uint8 weights×4
 * and finally uint16 triangle indices.
 */
export function write(file, m, rows, meta) {
  const n = m.pos.length,
    big = Math.max(...m.pos.flat().map(Math.abs)) * 1.0001,
    scale = big / 32767,
    S = 32;
  if (n > 65535) throw new Error('too many points');
  const b = Buffer.alloc(n * S),
    i8 = (x) => Math.round(clamp(x, -1, 1) * 127),
    u8 = (x) => Math.round(clamp(x) * 255);
  rows.forEach((r, i) => {
    let o = i * S;
    for (const c of m.pos[i]) {
      b.writeInt16LE(Math.round(c / scale), o);
      o += 2;
    }
    b.writeInt16LE(Math.round(clamp(r.stripe / 16, -1, 1) * 32767), o);
    o += 2;
    for (const c of r.normal) b.writeInt8(i8(c), o++);
    b.writeUInt8(u8(r.fur / 0.25), o++);
    for (const c of r.comb) b.writeInt8(i8(c), o++);
    b.writeUInt8(u8(r.open), o++);
    for (const c of [r.white, r.a, r.b, r.pink, r.points, r.wet, 0, 0]) b.writeUInt8(u8(c), o++);
    for (const c of r.bones) b.writeUInt8(c, o++);
    for (const c of r.weights) b.writeUInt8(c, o++);
  });
  const idx = Buffer.from(new Uint16Array(m.tri).buffer),
    j = JSON.stringify({ ...meta, scale, points: n, indices: m.tri.length }),
    pad = (4 - ((4 + Buffer.byteLength(j)) % 4)) % 4,
    head = Buffer.from(j + ' '.repeat(pad)),
    len = Buffer.alloc(4);
  len.writeUInt32LE(head.length);
  const z = gzipSync(Buffer.concat([len, head, b, idx]), { level: 9 });
  writeFileSync(file, z);
  console.log(
    file.split(/[\\/]/).pop(),
    n,
    'points',
    m.tri.length / 3,
    'triangles',
    (z.length / 1024).toFixed(0) + ' KB',
  );
}

/** Finish a sculpture. Parts marked `apart` get a skin of their own, so they can move away without pulling at the rest. */
export function finish(file, parts, { bones, ...rest }) {
  const skins = [parts.filter((s) => !s.apart), parts.filter((s) => s.apart)]
    .filter((group) => group.length)
    .map((group) => skin(group, { bones, ...rest }));
  const m = { pos: [], tri: [] },
    rows = [];
  for (const one of skins) {
    const start = m.pos.length;
    for (const p of one.m.pos) m.pos.push(p);
    for (const i of one.m.tri) m.tri.push(start + i);
    for (const row of one.rows) rows.push(row);
  }
  write(file, m, rows, { bones });
  return { f: blend(parts), m };
}

/** Mesh one closed skin and work out what every point needs to know. */
function skin(parts, { lo, hi, h, bones, stripe = () => 0, marks = () => ({}), quiet = () => 1 }) {
  const f = blend(parts),
    m = mesh(f, lo, hi, h),
    solid = parts.filter((s) => !s.cut),
    names = bones.map((x) => x.name);
  const rows = m.pos.map((p) => {
    const normal = slope(f, p),
      near = solid.map((s) => s.d(p)),
      low = Math.min(...near),
      soft = (k) => {
        const w = near.map((d) => Math.exp(-(d - low) * k));
        const t = w.reduce((a, b) => a + b);
        return w.map((x) => x / t);
      };
    const w = soft(26),
      wide = soft(16),
      sum = (k, d = 0) => wide.reduce((a, x, i) => a + x * (solid[i][k] ?? d), 0);
    const per = new Map();
    w.forEach((x, i) => {
      const spread = solid[i].bones?.(p) ?? [[solid[i].bone, 1]];
      for (const [b, s] of spread) per.set(b, (per.get(b) ?? 0) + x * s);
    });
    const top = [...per].sort((a, b) => b[1] - a[1]).slice(0, 4),
      tot = top.reduce((a, x) => a + x[1], 0),
      weights = top.map((x) => Math.round((x[1] / tot) * 255));
    weights[0] += 255 - weights.reduce((a, b) => a + b, 0);
    while (top.length < 4) {
      top.push([names[0], 0]);
      weights.push(0);
    }
    let flow = [0, 0, 0];
    wide.forEach((x, i) => {
      const q = solid[i].flow?.(p);
      if (q) flow = v.add(flow, v.mul(v.norm(q), x));
    });
    flow = v.sub(flow, v.mul(normal, v.dot(flow, normal)));
    const mk = marks(p, normal),
      o = openness(f, p, normal);
    return {
      normal,
      comb: flow,
      open: o,
      fur: sum('fur', 0.06) * quiet(p, normal),
      stripe: stripe(p, w, solid),
      white: clamp(sum('white') + (mk.white ?? 0)),
      a: clamp(sum('a') + (mk.a ?? 0)),
      b: clamp(sum('b') + (mk.b ?? 0)),
      pink: clamp(sum('pink') + (mk.pink ?? 0)),
      points: clamp(sum('points') + (mk.points ?? 0)),
      wet: mk.wet ?? 0,
      bones: top.map((x) => {
        const i = names.indexOf(x[0]);
        if (i < 0) throw new Error('no bone ' + x[0]);
        return i;
      }),
      weights,
    };
  });
  return { m, rows };
}
