import {
  type Bone,
  Euler,
  Group,
  type Material,
  Mesh,
  Quaternion,
  type ShaderMaterial,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import { coatById } from './coats';
import { Collar } from './Collar';
import { Face } from './Face';
import { applyCoat, furMaterial } from './fur';
import { applyLight, DAYLIGHT, type Light } from './light';
import { loadModel } from './model';
import { type Expression, express, type Mood } from './moods';
import { Paw } from './Paw';
import { Spring } from './Spring';

export type Pose = 'sit' | 'sleep' | 'walk';
type Turn = (bone: string, x: number, y?: number, z?: number) => void;
const limit = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** The legs in the order they step, as parts of one round. Running brings them closer together. */
const LEGS = [
  { name: 'hindL', walking: 0, running: 0, hind: true },
  { name: 'foreL', walking: 0.25, running: 0.12, hind: false },
  { name: 'hindR', walking: 0.5, running: 0.38, hind: true },
  { name: 'foreR', walking: 0.75, running: 0.5, hind: false },
];

/** The cat: a sculpted body with bones, fur on top, and springs that keep every movement soft. */
export class Cat {
  readonly group = new Group();
  pose: Pose = 'sit';
  mood: Mood = 'idle';
  /** True once there's a body to draw. */
  ready = false;
  /** For people who prefer less motion. */
  still = false;
  /** Where the cat should look, in world space. Null means it looks around by itself. */
  target: Vector3 | null = null;
  walkSpeed = 0;
  /** From 0, standing, to 1, ready to jump. */
  crouch = 0;
  /** Holds a fish, whatever its mood. A happy cat always has one. */
  carries = false;
  /** How loudly it purrs, from 0 to 1. Stroking turns it up. */
  purring = 0;

  private readonly fur: ShaderMaterial;
  private readonly face = new Face();
  private readonly collar = new Collar(this.face.ink);
  private readonly paw = new Paw();
  private body: SkinnedMesh | null = null;
  private bones: Record<string, Bone> = {};
  /** How the bones were when nothing had moved them yet. */
  private rest: Record<string, { place: Vector3; turned: Quaternion }> = {};
  private loads = 0;

  private readonly mind: Record<keyof Expression, Spring> = {
    yaw: new Spring(0, 70, 13),
    pitch: new Spring(0, 70, 13),
    roll: new Spring(0, 60, 9),
    lean: new Spring(0, 60, 11),
    gazeX: new Spring(0, 160, 25),
    gazeY: new Spring(0, 160, 25),
    open: new Spring(1, 260, 30),
    smile: new Spring(0, 160, 24),
    pupil: new Spring(0.4, 40, 12),
    earL: new Spring(0, 220, 14),
    earR: new Spring(0, 220, 14),
  };
  private readonly height = new Spring(0, 120, 9);
  private readonly low = new Spring(0, 90, 14);
  private readonly pressed = new Spring(0, 60, 14);
  private readonly speed = new Spring(0, 30, 11);

  private time = Math.random() * 40;
  /** How far round the legs are. */
  private step = 0;
  /** Seconds until the next one. */
  private blink = 2;
  private twitch = 3;
  private glance = 1;
  /** Seconds left. */
  private touched = 0;
  private readonly looking = new Vector3(0, 0, 1);
  private readonly hand = new Vector3();
  private readonly stroke = new Vector3();

  constructor(readonly shells = 22) {
    this.fur = furMaterial(shells);
    this.group.add(this.face.body, this.collar.body);
    this.dress('calico');
    this.lit(DAYLIGHT);
  }

  async setPose(pose: Pose): Promise<void> {
    const load = ++this.loads,
      model = await loadModel(pose);
    if (load !== this.loads) return; // another pose was asked for meanwhile
    this.body?.removeFromParent();
    this.body?.skeleton.dispose();
    const { root, bones, skeleton } = model.makeBones(),
      body = new SkinnedMesh(model.geometry, this.fur);
    model.geometry.instanceCount = this.shells;
    body.add(root);
    body.bind(skeleton);
    body.frustumCulled = false;
    body.boundingSphere = new Sphere(); // Three.js would measure every hair to know what to draw first, and `renderOrder` says that already
    body.renderOrder = 2;
    this.group.add(body);
    this.pose = pose;
    this.body = body;
    this.bones = bones;
    this.rest = Object.fromEntries(
      Object.entries(bones).map(([name, bone]) => [
        name,
        { place: bone.position.clone(), turned: bone.quaternion.clone() },
      ]),
    );

    root.updateMatrixWorld(true);
    this.fur.uniforms['uHead']!.value.copy(bones['head']!.matrixWorld);
    this.fur.uniforms['uUnhead']!.value.copy(bones['head']!.matrixWorld).invert();
    bones['head']!.add(this.face.body);
    const { chest } = bones,
      collar = this.collar.body;
    collar.visible = !!chest; // a sleeping cat hides it
    chest?.add(collar);
    this.paw.hold(bones['pawR']);
    if (pose === 'sit') {
      collar.position.set(0, 0.485, 0.15);
      collar.rotation.set(0, 0, 0);
    } else if (pose === 'walk') {
      collar.position.set(0, 0.25, 0.36);
      collar.rotation.set(0.55, 0, 0);
    }
    this.ready = true;
    this.update(0);
  }
  dress(id: string): void {
    const coat = coatById(id);
    applyCoat(this.fur, coat);
    this.face.dress(coat);
    this.collar.dress(coat);
    this.paw.dress(coat);
  }
  lit(light: Light): void {
    applyLight(this.fur, light);
    this.face.light(light);
    this.collar.light(light);
    this.paw.light(light);
  }

  /** A hand strokes the fur at a point, moving in a direction. */
  pet(at: Vector3, move: Vector3): void {
    this.hand.copy(at);
    this.stroke.lerp(move.clone().clampLength(0, 1), 0.35);
    this.touched = 0.35;
    this.purring = Math.min(1, this.purring + 0.05);
  }
  hop(speed = 3.4): void {
    this.height.kick(speed);
  }
  /** Waves a paw, if it's sitting. */
  hello(): void {
    if (!this.still) this.paw.wave();
  }
  flinch(): void {
    this.mind.earL.kick(9);
    this.mind.earR.kick(-9);
    this.height.kick(1.6);
  }

  update(dt: number): void {
    if (!this.body) return;
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const { time, bones, rest, mind, mood } = this,
      lively = this.still ? 0 : 1,
      petted = this.touched > 0;
    this.touched -= dt;
    if (!petted) this.purring = Math.max(0, this.purring - dt * 0.5);

    const wanted = this.express(dt, lively, petted);
    if (this.still) this.jump(wanted);
    for (const key in mind) mind[key as keyof Expression].to(wanted[key as keyof Expression], dt);
    const hop = this.height.to(0, dt),
      low = this.low.to(this.crouch, dt),
      lean = mind.lean.at,
      breath = Math.sin(time * (mood === 'asleep' ? 1.35 : 2)) * lively;

    const turn: Turn = (name, x, y = 0, z = 0) => {
      bones[name]?.quaternion.copy(rest[name]!.turned).multiply(quaternion.setFromEuler(euler.set(x, y, z)));
    };
    this.moveHead(turn, breath, lively);
    this.face.moveWhiskers(time, lively, (petted ? 0.12 : 0) - lean * 0.8);
    if (this.pose === 'sit') this.sit(dt, turn, breath, lively);
    else if (this.pose === 'sleep') this.sleep(turn, breath, lively);
    else this.walk(dt, turn, breath, low);

    const pace = Math.abs(this.speed.at),
      jolt = Math.min(1, Math.abs(hop) * 3);
    this.collar.bell.rotation.set(
      Math.sin(time * 7) * 0.12 * (pace + jolt) * lively,
      0,
      Math.sin(time * 5.5) * 0.18 * (pace * 0.8 + jolt) * lively,
    );

    // up in the air, and squashed a little on landing
    const tall = hop < 0 ? 1 + hop * 0.35 : 1;
    this.body.position.y = Math.max(-0.06, hop * 0.5);
    this.body.scale.set(1 / Math.sqrt(tall), tall, 1 / Math.sqrt(tall));
    this.hold(dt, lively);

    const { uTime, uWind, uHand, uStroke } = this.fur.uniforms;
    uTime!.value = time;
    uWind!.value = lively * (0.35 + pace * 0.9);
    uHand!.value.set(...this.hand, this.pressed.to(petted ? 1 : 0, dt));
    uStroke!.value.copy(this.stroke);
    this.stroke.multiplyScalar(Math.exp(-dt * 4));
  }

  private get holds(): boolean {
    return this.carries || this.mood === 'happy';
  }
  /** The fish in its mouth, and the fur that makes room for it. */
  private hold(dt: number, lively: number): void {
    const { mind } = this,
      { fish } = this.face,
      { uBite, uFish } = this.fur.uniforms;
    fish.update(dt, this.holds, mind.yaw.at + fish.shake, mind.pitch.at, mind.roll.at, lively);
    this.face.open(fish.bite);
    uBite!.value = fish.bite;
    if (fish.bite > 0) fish.measure(uFish!.value);
  }

  /** What the face should look like right now: a direction, a mood, a hand on the head, and blinks in between. */
  private express(dt: number, lively: number, petted: boolean): Expression {
    const { mind, mood } = this,
      head = this.bones['head']!.getWorldPosition(new Vector3()),
      face = express(mood, this.lookAround(dt, head), this.time, lively);
    if (petted && mood !== 'asleep') {
      face.open = 0;
      face.smile = 1;
      face.roll += limit((this.hand.x - head.x) * -0.35, -0.22, 0.22); // leans into the hand
      face.pitch -= 0.06;
    }
    // while it waves it tilts its head and beams
    const { up } = this.paw;
    face.roll -= up * 0.13;
    face.yaw += up * 0.06;
    if (up > 0.1) face.smile = 1;
    if (up > 0.6) face.open = 0;
    this.blink -= dt;
    if (this.blink < 0) this.blink = Math.random() < 0.18 ? 0.32 : 2 + Math.random() * 4.5; // sometimes twice in a row
    if (this.blink < 0.13 && face.open > 0.3 && lively) face.open = 0;
    this.twitch -= dt;
    if (this.twitch < 0 && lively) {
      this.twitch = 2.5 + Math.random() * 6;
      (Math.random() < 0.5 ? mind.earL : mind.earR).kick(6.5);
    }
    return face;
  }
  /** The head turns most of the way to what it looks at, and the eyes do the rest. */
  private lookAround(dt: number, head: Vector3): Expression {
    this.glance -= dt;
    if (!this.target && this.glance < 0) {
      this.glance = 1.4 + Math.random() * 3.2;
      this.looking.set((Math.random() - 0.5) * 1.1, (Math.random() - 0.45) * 0.5, 1).normalize();
    }
    const way = this.target ? this.target.clone().sub(head).normalize() : this.looking.clone();
    way.applyQuaternion(this.group.getWorldQuaternion(quaternion).invert());
    const side = Math.atan2(way.x, Math.max(0.15, way.z)),
      down = -Math.asin(limit(way.y, -1, 1)),
      yaw = limit(side * 0.62, -0.75, 0.75),
      pitch = limit(down * 0.6, -0.4, 0.42);
    return {
      yaw,
      pitch,
      roll: 0,
      lean: 0,
      gazeX: limit(side - yaw, -0.42, 0.42),
      gazeY: limit(-down + pitch, -0.32, 0.32),
      open: 1,
      smile: 0,
      pupil: 0.42,
      earL: 0,
      earR: 0,
    };
  }
  /** Takes on an expression at once, without any movement. */
  private jump(face: Expression): void {
    for (const key in this.mind) this.mind[key as keyof Expression].jump(face[key as keyof Expression]);
    this.face.fish.jump(this.holds);
    this.low.jump(this.crouch);
    this.height.jump(0);
    this.paw.rest();
  }

  private moveHead(turn: Turn, breath: number, lively: number): void {
    const { mind } = this,
      { lean, earL, earR } = mind,
      gazeX = mind.gazeX.at,
      gazeY = mind.gazeY.at,
      head = this.bones['head']!,
      purr = this.purring * Math.sin(this.time * 95) * 0.0035 * lively;
    turn('head', mind.pitch.at + lean.at * 0.3, mind.yaw.at + this.face.fish.shake * lively, mind.roll.at);
    head.position.copy(this.rest['head']!.place);
    head.position.y += breath * 0.007 + purr + lean.at * -0.05;
    head.position.z += lean.at * 0.5;
    turn('earL', -earL.at * 0.35, -earL.at * 0.5, earL.at * 0.42);
    turn('earR', -earR.at * 0.35, earR.at * 0.5, -earR.at * 0.42);
    for (const eye of this.face.eyes) {
      const gaze = vector.set(
        Math.sin(gazeX) * Math.cos(gazeY) - eye.side * 0.05,
        Math.sin(gazeY),
        Math.cos(gazeX) * Math.cos(gazeY),
      );
      eye.set(limit(mind.open.at, 0, 1.08), limit(mind.smile.at, 0, 1), mind.pupil.at, gaze);
    }
  }

  private sit(dt: number, turn: Turn, breath: number, lively: number): void {
    const { time, mood } = this;
    this.bones['chest']!.scale.set(1 + breath * 0.008, 1 + breath * 0.004, 1 + breath * 0.014);
    this.paw.aside = this.face.fish.bite;
    this.paw.move(dt, this.bones);
    turn('chest', this.mind.lean.at * 0.5, this.mind.yaw.at * 0.12, this.paw.up * 0.03);

    const wide = mood === 'away' ? 1.5 : mood === 'happy' ? 1.7 : 1,
      quick = mood === 'happy' ? 1.6 : 1;
    for (let i = 1; i < 6; i++)
      turn(
        `tail${i}`,
        Math.max(0, i - 3) * -0.05 * Math.sin(time * 1.5) * lively,
        Math.sin(time * 1.5 * quick - i * 0.65) * 0.055 * wide * lively * (i / 3),
        Math.sin(time * 1.1 - i * 0.5) * 0.06 * lively * Math.max(0, i - 2),
      );
  }
  private sleep(turn: Turn, breath: number, lively: number): void {
    this.bones['belly']!.scale.set(1 + breath * 0.012, 1 + breath * 0.028, 1 + breath * 0.012);
    this.bones['hips']?.scale.setScalar(1 + breath * 0.008);
    // now and then the tip of the tail moves, because it's dreaming
    const dream = Math.max(0, Math.sin(this.time * 0.5) - 0.7) * 0.3 * lively;
    for (let i = 3; i < 6; i++) turn(`tail${i}`, 0, Math.sin(this.time * 6 - i) * dream);
  }
  private walk(dt: number, turn: Turn, breath: number, low: number): void {
    const speed = this.speed.to(this.walkSpeed, dt),
      effort = Math.min(1, Math.abs(speed)),
      run = limit(Math.abs(speed) - 1, 0, 1),
      { time, bones, rest } = this;
    this.step += dt * (5.4 + run * 7) * speed;
    const { step } = this;
    for (const { name, walking, running, hind } of LEGS) {
      const at = step + (walking - run * running) * Math.PI * 2,
        swing = Math.sin(at) * (0.46 + run * 0.35) * effort,
        lift = Math.max(0, Math.cos(at)) * (0.75 + run * 0.4) * effort,
        way = hind ? 1 : -1;
      turn(name, -swing - way * low * 0.42 - lift * (hind ? 0.15 : 0.35));
      turn(`${name}2`, (hind ? 1 : 0.95) * lift + way * low * 0.75);
    }

    const hips = bones['hips']!,
      chest = bones['chest']!;
    hips.position.copy(rest['hips']!.place);
    hips.position.y += Math.abs(Math.sin(step)) * 0.028 * effort + breath * 0.004 - low * 0.17;
    chest.position.copy(rest['chest']!.place);
    chest.position.y += Math.abs(Math.cos(step)) * 0.028 * effort + breath * 0.004 - low * 0.24;
    turn('chest', low * 0.1 + Math.sin(step * 2) * 0.03 * run, 0, Math.sin(step) * 0.035 * effort);
    turn(
      'hips',
      -low * 0.12 + Math.sin(step * 2 + 1) * 0.06 * run,
      Math.sin(step) * 0.05 * effort + Math.sin(time * 13) * 0.07 * low, // the wiggle before a jump
      Math.cos(step) * 0.04 * effort,
    );
    for (let i = 0; i < 6; i++)
      turn(
        `tail${i}`,
        -run * 0.12 + Math.sin(time * 2 - i * 0.6) * 0.035 + low * 0.14,
        0,
        Math.sin(time * (1.8 + low * 7) + step * 0.5 - i * 0.55) * (0.07 + low * 0.06 * i),
      );
  }

  dispose(): void {
    this.loads++;
    this.body?.skeleton.dispose();
    const materials: Material[] = [this.fur, this.paw.material, ...this.face.materials, ...this.collar.materials];
    for (const material of materials) material.dispose();
    this.group.traverse((thing) => {
      if (thing instanceof Mesh && !(thing instanceof SkinnedMesh)) thing.geometry.dispose();
    });
  }
}
// used over and over, so that moving doesn't leave garbage behind
const quaternion = new Quaternion(),
  euler = new Euler(),
  vector = new Vector3();
