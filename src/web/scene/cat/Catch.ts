import { Group, Vector3, type Vector4 } from 'three';
import { type Bend, FishBody } from './fish';
import { applyLight, type Light } from './light';
import { Spring } from './Spring';

/** Where the teeth hold it, seen from the middle of the head, and how large it is. */
const GRIP = new Vector3(-0.02, -0.325, 0.555),
  SIZE = 0.88;
const FLAPS = 0.75, // seconds
  SHAKE = 0.6;

/** The fish that the cat has just caught. It lies across the mouth, and its two ends hang down. */
export class Catch {
  readonly body = new Group();
  private readonly fish = new FishBody(true);
  private readonly size = new Spring(0, 190, 15);
  /** Each follows the head a little late. */
  private readonly yaw = new Spring(0, 85, 7);
  private readonly pitch = new Spring(0, 85, 7);
  private readonly roll = new Spring(0, 85, 7);
  private held = false;
  /** Seconds until it flaps again, and seconds since it last began to. */
  private rest = 3;
  private flapping = FLAPS;
  /** Seconds since it was caught. */
  private since = SHAKE;
  private readonly now: Bend = { head: 0, tail: 0, wrap: 0, flap: 0 };

  constructor() {
    this.body.add(this.fish.mesh);
    this.body.position.copy(GRIP);
    this.body.visible = false;
  }
  light(light: Light): void {
    applyLight(this.fish.skin, light);
  }
  get material() {
    return this.fish.skin;
  }
  /** How far the mouth is open for it, from 0 to 1. */
  get bite(): number {
    return Math.min(1, Math.max(0, this.size.at));
  }
  /** A cat shakes its head once or twice when it has caught something. */
  get shake(): number {
    const left = Math.max(0, 1 - this.since / SHAKE);
    return Math.sin(this.since * 27) * 0.13 * left * left;
  }
  /** Takes it, or lets go of it, without any movement. */
  jump(held: boolean): void {
    this.held = held;
    this.size.jump(held ? 1 : 0);
    this.since = SHAKE;
    this.flapping = FLAPS;
  }

  /** `yaw`, `pitch` and `roll` are how the head is turned. */
  update(dt: number, held: boolean, yaw: number, pitch: number, roll: number, lively: number): void {
    if (held && !this.held) {
      this.since = this.flapping = 0;
      this.rest = 3;
    }
    this.held = held;
    this.since += dt;
    const size = this.size.to(held ? 1 : 0, dt);
    this.body.visible = size > 0.02;
    if (!lively) {
      this.yaw.jump(yaw);
      this.pitch.jump(pitch);
      this.roll.jump(roll);
    }
    const aside = (this.yaw.to(yaw, dt) - yaw) * lively,
      nod = (this.pitch.to(pitch, dt) - pitch) * lively,
      tilt = (this.roll.to(roll, dt) - roll) * lively;
    if (!this.body.visible) return;

    this.rest -= dt;
    if (this.rest < 0) {
      this.rest = 3.5 + Math.random() * 4.5;
      this.flapping = 0;
    }
    this.flapping += dt;
    const left = Math.max(0, 1 - this.flapping / FLAPS),
      flap = Math.sin((this.flapping / FLAPS) * Math.PI * 6) * Math.sqrt(left) * lively;

    const { now } = this;
    // gravity pulls both ends down, also when the head is tilted
    now.head = 0.85 - roll * 0.5 - tilt * 1.6 - nod * 1.4;
    now.tail = 1.15 + roll * 0.5 + tilt * 2 - nod * 1.8 - Math.abs(flap) * 0.35;
    now.wrap = 0.38;
    const swing = flap * 0.9 - aside * 1.6;
    now.flap = Math.min(0, swing); // only away from the cheek
    this.fish.bend(now);
    this.body.scale.setScalar(SIZE * Math.max(0.001, size));
    this.body.rotation.set(0.12 + nod * 0.3, aside * 0.35, 0.03 + tilt * 0.35);
  }

  /** Three places along the fish in world space, for the fur to make room and to lie in its shadow. The fourth number is how thick it is there. */
  measure(places: readonly Vector4[]): void {
    const { head, tail, wrap } = this.now;
    this.body.updateWorldMatrix(true, false);
    const thick = this.body.matrixWorld.getMaxScaleOnAxis();
    [-0.33, 0, 0.36].forEach((x, i) => {
      const droop = (x < 0 ? head : tail) / 2;
      spot.set(x * (1 - (droop * x) ** 2), -droop * x * x, (-wrap / 2) * x * x).applyMatrix4(this.body.matrixWorld);
      places[i]!.set(spot.x, spot.y, spot.z, thick * [0.1, 0.16, 0.05][i]!);
    });
  }
}
const spot = new Vector3();
