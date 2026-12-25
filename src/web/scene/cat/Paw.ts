import { type Bone, Euler, Group, type Material, Mesh, Quaternion, SphereGeometry } from 'three';
import type { Coat } from './coats';
import { gloss } from './gloss';
import { applyLight, type Light } from './light';

const WAVES = 3,
  EACH = 0.5, // seconds
  UP = 0.5,
  LONG = UP + WAVES * EACH + 0.55;
/** From 0 to 1 while `time` goes from `from` to `to`, starting and ending gently. */
const ease = (time: number, from: number, to: number): number => {
  const part = Math.min(1, Math.max(0, (time - from) / (to - from)));
  return part * part * part * (part * (part * 6 - 15) + 10);
};
/** Up at the start and down at the end. */
const lift = (time: number, late: number): number =>
  ease(time, late, late + UP) - ease(time, LONG - 0.55 - late * 0.8, LONG - late * 0.8);

/**
 * The paw that says hello. A wave runs on its own clock and always from start to finish: the shoulder leads,
 * the elbow follows, and the paw comes last.
 */
export class Paw {
  /** How far the paw is up, from 0 to 1. */
  up = 0;
  /** From 0 to 1, how much further out it waves, to leave room for what hangs from the mouth. */
  aside = 0;
  private time = LONG;
  private readonly pads = new Group();
  private readonly skin = gloss('skin', '#f0908c');

  constructor() {
    const ball = new SphereGeometry(1, 20, 14);
    // one big pad and four beans, a little in front of the fur
    for (const [x, z, wide, long] of [
      [0, -0.035, 0.074, 0.056],
      [-0.09, 0.085, 0.026, 0.034],
      [-0.033, 0.122, 0.027, 0.037],
      [0.033, 0.122, 0.027, 0.037],
      [0.09, 0.085, 0.026, 0.034],
    ] as const) {
      const pad = new Mesh(ball, this.skin);
      pad.position.set(x, 0, z);
      pad.scale.set(wide, 0.03, long);
      this.pads.add(pad);
    }
    this.pads.position.set(-0.003, -0.205, 0.115);
    this.pads.rotation.y = 0.07;
    this.pads.visible = false;
  }
  hold(paw: Bone | undefined): void {
    this.time = LONG;
    this.up = 0;
    this.pads.removeFromParent();
    paw?.add(this.pads);
  }
  wave(): void {
    if (this.time >= LONG) this.time = 0;
  }
  rest(): void {
    this.time = LONG;
  }
  dress(coat: Coat): void {
    this.skin.uniforms['uColor']!.value.set(coat.nose);
  }
  light(light: Light): void {
    applyLight(this.skin, light);
  }
  get material(): Material {
    return this.skin;
  }

  move(dt: number, bones: Record<string, Bone>): void {
    this.time = Math.min(LONG, this.time + dt);
    const { time, aside } = this,
      shoulder = lift(time, 0),
      elbow = lift(time, 0.06),
      wrist = lift(time, 0.12),
      swing = (late: number) =>
        Math.sin(((time - UP * 0.8 - late) / EACH) * Math.PI * 2) *
        ease(time, UP * 0.6, UP + 0.2) *
        (1 - ease(time, LONG - 0.85, LONG - 0.45));
    this.up = elbow;
    this.pads.visible = wrist > 0.1;
    // Each part is turned as seen from the body, so the paw stays upright whatever the shoulder does
    arm.setFromEuler(euler.set(-1.02 * shoulder, (1 + aside * 0.22) * shoulder, 0, 'YXZ'));
    fore.setFromEuler(euler.set(-2.5 * elbow, 0, -(0.3 + aside * 0.31 + swing(0) * 0.3) * elbow, 'ZXY'));
    paw.setFromEuler(euler.set(-1.75 * wrist, 0, -(0.22 + aside * 0.2 + swing(0.05) * 0.52) * wrist, 'ZXY'));
    bones['armR']!.quaternion.copy(arm);
    bones['armR2']!.quaternion.copy(arm.invert().multiply(fore));
    bones['pawR']!.quaternion.copy(fore.invert().multiply(paw));
  }
}
const arm = new Quaternion(),
  fore = new Quaternion(),
  paw = new Quaternion(),
  euler = new Euler();
