/** Drops coins into the jar one by one and lets them come to rest, so the heap in the pictures is a real one. */
import { Quaternion, Vector3 } from 'three';

export const COIN = { radius: 0.335, half: 0.05 };
export interface Coin {
  at: Vector3;
  turn: Quaternion;
}
/** Inside of the jar as seen from its axis: below 0 is room for coins. The shader draws the same shape. */
const INSIDE = { radius: 0.915, low: 0.15, high: 2.02, foot: 0.17, shoulder: 0.4, neck: 0.63 };
function wall(out: number, y: number): number {
  const half = (INSIDE.high - INSIDE.low) / 2,
    up = y - (INSIDE.low + half),
    round = up > 0 ? INSIDE.shoulder : INSIDE.foot,
    a = out - INSIDE.radius + round,
    b = Math.abs(up) - half + round,
    body = Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - round;
  return y > INSIDE.high - 0.2 ? Math.min(body, Math.max(out - INSIDE.neck, y - 3)) : body;
}

let seed = 11;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Points all over a coin. Where one is inside something else, the two touch. */
const SKIN: Vector3[] = [];
for (const y of [-COIN.half, COIN.half]) {
  for (let i = 0; i < 32; i++)
    SKIN.push(new Vector3(Math.cos((i / 16) * Math.PI) * COIN.radius, y, Math.sin((i / 16) * Math.PI) * COIN.radius));
  for (let i = 0; i < 8; i++)
    SKIN.push(
      new Vector3(
        Math.cos((i / 4) * Math.PI) * COIN.radius * 0.55,
        y,
        Math.sin((i / 4) * Math.PI) * COIN.radius * 0.55,
      ),
    );
}
const placed = (coin: Coin) => SKIN.map((p) => p.clone().applyQuaternion(coin.turn).add(coin.at));

const STEP = 1 / 480,
  ROUND = 1 / (0.5 * COIN.radius ** 2), // how easily it spins around its axis, and tips over
  TIP = 1 / (0.25 * COIN.radius ** 2 + COIN.half ** 2 / 3);
const local = new Vector3(),
  back = new Quaternion();
/** How deep a point is inside a coin, and which way is out. */
function depth(coin: Coin, point: Vector3, out: Vector3): number {
  local.copy(point).sub(coin.at).applyQuaternion(back.copy(coin.turn).invert());
  const far = Math.hypot(local.x, local.z),
    side = far - COIN.radius,
    face = Math.abs(local.y) - COIN.half;
  if (side >= 0 || face >= 0) return 0;
  if (side > face) out.set(local.x / far, 0, local.z / far);
  else out.set(0, Math.sign(local.y), 0);
  out.applyQuaternion(coin.turn);
  return -Math.max(side, face);
}

function settle(coin: Coin, heap: Coin[], skins: Vector3[][]): number {
  const speed = new Vector3(),
    spin = new Vector3((random() - 0.5) * 6, 0, (random() - 0.5) * 6),
    was: Coin = { at: new Vector3(), turn: new Quaternion() },
    arm = new Vector3(),
    out = new Vector3(),
    lever = new Vector3(),
    move = new Vector3(),
    point = new Vector3(),
    old = new Vector3(),
    change = new Quaternion();
  let deepest = 0,
    still = 0;
  /** Turning the coin by a push at the end of an arm. */
  const twist = (a: Vector3, push: Vector3) => {
    lever.crossVectors(a, push).applyQuaternion(back.copy(coin.turn).invert());
    lever.set(lever.x * TIP, lever.y * ROUND, lever.z * TIP).applyQuaternion(coin.turn);
    change.set(lever.x / 2, lever.y / 2, lever.z / 2, 0).multiply(coin.turn);
    coin.turn.set(coin.turn.x + change.x, coin.turn.y + change.y, coin.turn.z + change.z, coin.turn.w + change.w);
    coin.turn.normalize();
  };
  const ease = (a: Vector3, way: Vector3) => {
    lever.crossVectors(a, way).applyQuaternion(back.copy(coin.turn).invert());
    return 1 + lever.x ** 2 * TIP + lever.y ** 2 * ROUND + lever.z ** 2 * TIP;
  };
  const touch = (at: Vector3, way: Vector3, deep: number) => {
    deepest = Math.max(deepest, deep);
    arm.copy(at).sub(coin.at);
    const push = deep / ease(arm, way);
    // Where this spot of the coin was a moment ago: friction holds it there
    old.copy(arm).applyQuaternion(back.copy(coin.turn).invert()).applyQuaternion(was.turn).add(was.at);
    move.copy(way).multiplyScalar(push);
    coin.at.add(move);
    twist(arm, move);
    move.copy(at).sub(old);
    move.addScaledVector(way, -move.dot(way));
    const slid = move.length();
    if (slid < 1e-9) return;
    move.divideScalar(slid);
    move.multiplyScalar(-Math.min(slid / ease(arm, move), push * 0.42));
    coin.at.add(move);
    twist(arm, move);
  };
  for (let step = 0; step < 480 * 4 && still < 60; step++) {
    was.at.copy(coin.at);
    was.turn.copy(coin.turn);
    speed.y -= 9 * STEP;
    coin.at.addScaledVector(speed, STEP);
    change.set((spin.x * STEP) / 2, (spin.y * STEP) / 2, (spin.z * STEP) / 2, 0).multiply(coin.turn);
    coin.turn.set(coin.turn.x + change.x, coin.turn.y + change.y, coin.turn.z + change.z, coin.turn.w + change.w);
    coin.turn.normalize();
    deepest = 0;
    for (const p of SKIN) {
      point.copy(p).applyQuaternion(coin.turn).add(coin.at);
      const far = Math.hypot(point.x, point.z),
        deep = wall(far, point.y);
      if (deep <= 0) continue;
      const e = 0.0005,
        a = (wall(far + e, point.y) - deep) / e,
        b = (wall(far, point.y + e) - deep) / e;
      out.set((-a * point.x) / (far || 1), -b, (-a * point.z) / (far || 1)).normalize();
      touch(point, out, deep);
    }
    for (let i = 0; i < heap.length; i++) {
      const other = heap[i]!;
      if (other.at.distanceToSquared(coin.at) > (2 * COIN.radius + 0.05) ** 2) continue;
      for (const p of SKIN) {
        point.copy(p).applyQuaternion(coin.turn).add(coin.at);
        const deep = depth(other, point, out);
        if (deep > 0) touch(point, out, deep);
      }
      for (const p of skins[i]!) {
        const deep = depth(coin, p, out);
        if (deep > 0) touch(p, out.negate(), deep);
      }
    }
    speed.copy(coin.at).sub(was.at).divideScalar(STEP).multiplyScalar(0.999);
    change.copy(coin.turn).multiply(back.copy(was.turn).invert());
    spin.set(change.x, change.y, change.z).multiplyScalar(((change.w < 0 ? -2 : 2) / STEP) * 0.997);
    still = speed.length() < 0.03 && spin.length() < 0.12 ? still + 1 : 0;
  }
  return still < 60 ? 1 : deepest;
}

/** Coins are round, so each can be turned until its sign is easy to read, though not too neatly. */
function upright(coin: Coin, eye: Vector3): void {
  const axis = new Vector3(0, 1, 0).applyQuaternion(coin.turn),
    sign = new Vector3(0, 0, 1).applyQuaternion(coin.turn),
    top = new Vector3(0, 1, 0).addScaledVector(eye, -eye.y),
    up = top.addScaledVector(axis, -axis.dot(top)).normalize(),
    turn = Math.atan2(axis.dot(sign.clone().cross(up)), sign.dot(up)),
    facing = Math.abs(axis.dot(eye)) > 0.4;
  coin.turn.multiply(
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), facing ? turn + (random() - 0.5) * 1.3 : random() * 6.3),
  );
}

/** A heap up to the brim. Of a few tries each coin takes the lowest place, or one where its face shows. */
export function heapUp(eye: Vector3): Coin[] {
  const heap: Coin[] = [],
    skins: Vector3[][] = [],
    face = new Vector3();
  while (heap.length < 130) {
    let best: Coin | null = null,
      least = Infinity;
    for (let i = 0; i < 9; i++) {
      const top = Math.max(0.2, ...heap.map((c) => c.at.y)),
        high = top < 1.2 ? top + 0.5 : 2.1,
        reach = top < 1.2 ? 0.55 : 0.24,
        around = random() * 7,
        out = Math.sqrt(random()) * reach,
        coin: Coin = {
          at: new Vector3(Math.cos(around) * out, high, Math.sin(around) * out),
          turn: new Quaternion()
            .setFromAxisAngle(new Vector3(random() - 0.5, 0, random() - 0.5).normalize(), random() * 1.5)
            .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), random() * 6.3)),
        },
        deep = settle(coin, heap, skins);
      face.set(0, 1, 0).applyQuaternion(coin.turn);
      const seen = Math.abs(face.dot(eye)),
        score = coin.at.y - Math.max(0, seen - 0.35) * 0.2 + (deep > 0.006 ? 1 + deep * 50 : 0);
      if (score < least) [best, least] = [coin, score];
    }
    if (!best || best.at.y > 1.93) break;
    upright(best, eye);
    heap.push(best);
    skins.push(placed(best));
  }
  return heap;
}
