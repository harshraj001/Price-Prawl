import { pacing } from '../../lib/speaker';
import { Group, Mesh, PlaneGeometry } from 'three';
import type { Cat } from '../cat/Cat';
import { softShadow } from './shaders';
import { RUN, seenAt, VIEW } from './view';

export interface Ground {
  /** How many units wide the view is. */
  readonly across: number;
  /** The height to stand on at x. */
  roofAt(x: number): number;
}

/** On a wide roof the cat keeps back from the edge. Beside a taller wall it walks along the ledge in front of it. */
const BACK = -0.5,
  LEDGE = 0.34;
/** How far above the roof it drops in, and the room it needs under the top of the picture. */
const DROP = 1.6,
  TALL = 2.6;
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/** Moves the cat over the roofs: it runs to a goal, jumps up to higher roofs and drops onto lower ones. */
export class Walker {
  readonly body = new Group();
  cat: Cat | null = null;
  still = false;
  x = 0;
  y = 0;
  goal = 0;
  private z = BACK;
  /** How fast it's going up. */
  private rise = 0;
  private facing: 1 | -1 = 1;
  /** Follows `facing`, but takes a moment to turn round. */
  private turned = 1;
  private crouch = 0;
  private race: { ms: number; past: number; end: () => void } | null = null;
  private readonly shadow = new Mesh(new PlaneGeometry(1, 1), softShadow());

  constructor(private readonly ground: Ground) {
    this.shadow.rotation.x = -Math.PI / 2;
    this.body.add(this.shadow);
    this.body.visible = false;
  }
  get here(): boolean {
    return this.body.visible;
  }

  /** Drops in from a little above the roof. */
  enter(x: number): void {
    this.x = this.goal = x;
    const roof = this.ground.roofAt(x),
      room = VIEW.floor + VIEW.high - TALL - roof;
    this.y = roof + (this.still ? 0 : Math.max(0, Math.min(DROP, room)));
    this.rise = 0;
    this.facing = -1;
    this.crouch = 0;
    this.body.visible = true;
  }
  leave(): void {
    this.body.visible = false;
    this.race = null;
  }
  /** Stands at the goal at once, without a walk. */
  jump(): void {
    this.x = this.goal;
    this.land();
  }
  land(): void {
    this.y = this.ground.roofAt(this.x);
  }
  /** Drops in at the start of a run and crouches there. */
  getReady(): void {
    this.enter(RUN.from * this.ground.across);
    this.facing = this.turned = 1;
    this.crouch = 1;
  }
  /** Runs all the way in a set time, for the game. */
  dash(ms: number, end: () => void): void {
    this.getReady();
    this.land();
    this.crouch = 0;
    this.race = { ms, past: 0, end };
  }
  pounce(): void {
    this.race = null;
    this.goal = this.x;
    this.cat?.hop(9);
  }

  /** Says whether it moved, along or up and down. */
  update(dt: number): boolean {
    const { cat, ground } = this;
    if (!cat || !this.here) return false;
    const { x: before, y: beforeUp } = this;
    if (this.race) this.keepRacing(dt);
    else this.approach(dt);

    // up and down, like on a spring. It jumps a little before it gets to a higher roof
    const speed = Math.abs(this.x - before) / Math.max(dt, 1e-4),
      below = ground.roofAt(this.x),
      ahead = ground.roofAt(this.x + this.facing * Math.min(0.55, speed * 0.05));
    this.rise += ((Math.max(below, ahead) - this.y) * 260 - this.rise * 24) * dt;
    this.y += this.rise * dt;
    if (this.y < below - 0.03) {
      this.y = below - 0.03;
      this.rise = Math.max(0, this.rise);
    }

    this.turned += (this.facing - this.turned) * (1 - Math.exp(-14 * dt));
    const beside = Math.max(ground.roofAt(this.x - 0.95), ground.roofAt(this.x + 0.95)),
      depth = beside > this.y + 0.35 ? LEDGE : BACK;
    this.z = this.still ? depth : this.z + (depth - this.z) * (1 - Math.exp(-9 * dt));

    this.body.position.set(...seenAt(this.x, this.y, this.z, ground.across));
    cat.group.rotation.set(0, ((this.turned * Math.PI) / 2) * 0.86, 0);
    cat.group.rotation.z = clamp(this.rise * 0.045, 0.35) * Math.sign(this.turned || 1);
    cat.walkSpeed = speed < 0.12 ? 0 : Math.min(2, 0.6 + speed * 0.16);
    cat.crouch = this.crouch;
    cat.still = this.still;
    cat.update(dt);

    // the shadow stays on the roof, and fades as the cat goes up
    const above = Math.max(0, this.y - below);
    this.shadow.position.y = below - this.y + 0.012;
    this.shadow.scale.set(2.1 - above * 0.5, 1.15 - above * 0.3, 1);
    this.shadow.material.opacity = 0.42 / (1 + above * 2.2);
    if (!this.race && above < 0.05) pacing(Math.abs(this.x - before), 'plaster');
    return Math.abs(this.x - before) > 1e-4 || Math.abs(this.y - beforeUp) > 1e-3;
  }
  private keepRacing(dt: number): void {
    const race = this.race!;
    race.past += dt * 1000;
    const part = Math.min(1, race.past / race.ms);
    this.x = this.goal = (RUN.from + (RUN.to - RUN.from) * part) * this.ground.across;
    this.facing = 1;
    if (part < 1) return;
    this.race = null;
    race.end();
  }
  private approach(dt: number): void {
    const left = this.goal - this.x;
    this.x += clamp(left * (1 - Math.exp(-10 * dt)), 15 * dt);
    if (Math.abs(left) > 0.06) this.facing = left < 0 ? -1 : 1;
  }
}
