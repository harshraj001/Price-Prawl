import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  SkinnedMesh,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  Vector4,
  type ShaderMaterial,
} from 'three';
import { coatById, type Coat } from './coats';
import { Eye } from './eyes';
import face from './face.json';
import { applyCoat, applyLight, DAYLIGHT, furMaterial, type Light } from './fur';
import { gloss, lightGloss } from './gloss';
import { loadModel } from './model';

export type Pose = 'sit' | 'sleep' | 'walk';
export type Mood = 'idle' | 'happy' | 'asleep' | 'away' | 'puzzled' | 'listen' | 'proud' | 'startled';
const V = (a: number[]) => new Vector3(a[0], a[1], a[2]);

/** A value that chases its target. Lower damping lets it overshoot a little, which reads as alive. */
class Spring {
  v = 0;
  s = 0;
  constructor(
    public x = 0,
    readonly k = 90,
    readonly c = 14,
  ) {}
  to(t: number, dt: number): number {
    const n = Math.max(1, Math.ceil(dt / 0.012)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((t - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  jump(x: number): void {
    this.x = x;
    this.v = 0;
  }
}

export class Cat {
  readonly group = new Group();
  pose: Pose = 'sit';
  mood: Mood = 'idle';
  ready = false;
  still = false;
  /** Where the cat should look, in world space. Null means it looks around by itself. */
  target: Vector3 | null = null;
  walkSpeed = 0;
  crouch = 0;
  purring = 0;
  private coat: Coat = coatById('calico');
  private readonly fur: ShaderMaterial;
  private readonly glossy: ShaderMaterial[] = [];
  private mesh: SkinnedMesh | null = null;
  private bones: Record<string, Bone> = {};
  private rest: Record<string, { p: Vector3; q: Quaternion }> = {};
  private readonly head = new Group();
  private readonly neck = new Group();
  private readonly eyes = [new Eye(-1), new Eye(1)] as const;
  private readonly fish = new Group();
  private fishBone: Bone | null = null;
  private readonly nose = new Group();
  private readonly whiskers: Group[] = [];
  private readonly line = new MeshBasicMaterial();
  private readonly whisker = new MeshBasicMaterial({ side: DoubleSide });
  private readonly collarMat = gloss('cloth', '#d3145c');
  private readonly sp = {
    yaw: new Spring(0, 70, 13),
    pitch: new Spring(0, 70, 13),
    roll: new Spring(0, 60, 9),
    open: new Spring(1, 260, 30),
    smile: new Spring(0, 160, 24),
    pupil: new Spring(0.4, 40, 12),
    gx: new Spring(0, 160, 25),
    gy: new Spring(0, 160, 25),
    earL: new Spring(0, 220, 14),
    earR: new Spring(0, 220, 14),
    lean: new Spring(0, 60, 11),
    fish: new Spring(0, 150, 13),
    arm: new Spring(0, 90, 11),
    hop: new Spring(0, 120, 9),
    low: new Spring(0, 90, 14),
    press: new Spring(0, 60, 14),
    speed: new Spring(0, 30, 11),
  };
  private t = Math.random() * 40;
  private step = 0;
  private blink = 2;
  private twitch = 3;
  private glance = 1;
  private look = new Vector3(0, 0, 1);
  private wave = 0;
  private stroke = new Vector3();
  private hand = new Vector3();
  private handOn = 0;
  private load = 0;

  constructor(readonly shells = 22) {
    this.fur = furMaterial(shells);
    this.group.add(this.head, this.neck);
    this.build();
    this.dress(this.coat.id);
    this.lit(DAYLIGHT);
  }
  private build(): void {
    for (const e of this.eyes) this.head.add(e.group);
    const noseMat = gloss('skin', '#ec8a86');
    this.glossy.push(noseMat, this.collarMat);
    this.nose.position.copy(V(face.nose));
    this.nose.rotation.x = -0.12;
    this.head.add(this.nose);
    void loadModel('nose')
      .then((m) => {
        const g = m.geometry.clone();
        this.nose.add(new Mesh(g, noseMat));
      })
      .catch(() => {});
    const tube = (p: number[][], r: number) => {
      const m = new Mesh(new TubeGeometry(new CatmullRomCurve3(p.map(V)), 20, r, 6), this.line);
      this.head.add(m);
      return m;
    };
    tube(face.lip, 0.0085);
    for (const m of face.mouth) tube(m, 0.0095);
    const dot = new SphereGeometry(0.0085, 8, 6);
    for (const d of face.dots) {
      const m = new Mesh(dot, this.line);
      m.position.copy(V(d));
      m.scale.setScalar(0.75);
      this.head.add(m);
    }
    // whiskers: long, thin, slightly drooping, thinner towards the tip
    const strand = (at: number[], dir: Vector3, len: number, r: number) => {
      const g = new Group();
      g.position.set(at[1]!, at[2]!, at[3]!);
      const n = 14,
        pos: number[] = [],
        idx: number[] = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          c = dir
            .clone()
            .multiplyScalar(len * u)
            .add(new Vector3(0, -0.16 * len * u * u, -0.2 * len * u * u)),
          w = r * (1 - u * 0.92);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          pos.push(c.x, c.y + Math.cos(a) * w, c.z + Math.sin(a) * w);
        }
        if (i < n)
          for (let k = 0; k < 4; k++) {
            const a = i * 4 + k,
              b = i * 4 + ((k + 1) % 4);
            idx.push(a, b, a + 4, b, b + 4, a + 4);
          }
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      g.add(new Mesh(geo, this.whisker));
      this.head.add(g);
      this.whiskers.push(g);
    };
    face.whiskers.forEach((w, i) => {
      const s = w[0]!,
        k = i % 4;
      strand(
        w,
        new Vector3(s * 0.95, [0.2, 0.02, -0.16, 0.38][k]!, 0.22).normalize(),
        [0.66, 0.7, 0.58, 0.5][k]!,
        0.0065,
      );
    });
    face.brows.forEach((w, i) =>
      strand(w, new Vector3(w[0]! * (0.35 + 0.3 * (i % 2)), 0.9, 0.42).normalize(), 0.3, 0.005),
    );
    // collar with a price tag for a bell
    const ring = new Mesh(new TorusGeometry(0.44, 0.05, 14, 64), this.collarMat);
    ring.rotation.x = Math.PI / 2 + 0.3;
    ring.scale.set(1, 0.94, 0.95);
    this.neck.add(ring);
    const gold = gloss('metal', '#ffc23a');
    this.glossy.push(gold);
    const bell = new Group(),
      ball = new Mesh(new SphereGeometry(0.082, 28, 20), gold),
      slot = new Mesh(new TorusGeometry(0.0815, 0.0075, 8, 40), this.line),
      hoop = new Mesh(new TorusGeometry(0.028, 0.009, 8, 20), gold);
    slot.rotation.x = Math.PI / 2;
    slot.position.y = -0.012;
    hoop.position.y = 0.092;
    const hole = new Mesh(new SphereGeometry(0.014, 10, 8), this.line);
    hole.position.set(0, -0.012, 0.079);
    bell.add(ball, slot, hoop, hole);
    bell.position.set(0, -0.235, 0.47);
    bell.name = 'bell';
    this.neck.add(bell);
    const fishMat = gloss('fish', '#ff8a3c');
    this.glossy.push(fishMat);
    this.fish.visible = false;
    this.head.add(this.fish);
    void loadModel('fish')
      .then((m) => {
        const { root, bones, skeleton } = m.makeBones(),
          s = new SkinnedMesh(m.geometry.clone(), fishMat);
        s.add(root);
        s.bind(skeleton);
        s.frustumCulled = false;
        this.fishBone = bones['tail']!;
        this.fish.add(s);
      })
      .catch(() => {});
    this.fish.position.set(0.0, -0.265, 0.665);
    this.fish.rotation.set(0.1, 0.0, 0.08);
  }

  async setPose(pose: Pose): Promise<void> {
    const turn = ++this.load,
      model = await loadModel(pose);
    if (turn !== this.load) return;
    if (this.mesh) {
      this.mesh.removeFromParent();
      this.mesh.skeleton.dispose();
    }
    const { root, bones, skeleton } = model.makeBones();
    model.geometry.instanceCount = this.shells;
    const mesh = new SkinnedMesh(model.geometry, this.fur);
    mesh.add(root);
    mesh.bind(skeleton);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    this.pose = pose;
    this.mesh = mesh;
    this.bones = bones;
    this.rest = Object.fromEntries(
      Object.entries(bones).map(([k, b]) => [k, { p: b.position.clone(), q: b.quaternion.clone() }]),
    );
    this.group.add(mesh);
    bones['head']!.add(this.head);
    const chest = bones['chest'];
    this.neck.visible = !!chest;
    if (chest) {
      chest.add(this.neck);
      if (pose === 'sit') {
        this.neck.position.set(0, 1.235 - 0.75, 0.1 + 0.05);
        this.neck.rotation.set(0, 0, 0);
      } else {
        this.neck.position.set(0, 1.17 - 0.92, 0.66 - 0.3);
        this.neck.rotation.set(0.55, 0, 0);
      }
    }
    this.ready = true;
    this.update(0);
  }
  dress(id: string): void {
    const c = (this.coat = coatById(id));
    applyCoat(this.fur, c);
    this.eyes[0].colours(c.iris, c.irisIn, c.lids[0], c.ink);
    this.eyes[1].colours(c.iris, c.irisIn, c.lids[1], c.ink);
    this.line.color.set(c.ink);
    (this.collarMat.uniforms['uColor']!.value as Color).set(c.collar);
    (this.glossy[0]!.uniforms['uColor']!.value as Color).set(c.nose);
    this.whisker.color.set(c.id === 'midnight' || c.id === 'tuxedo' ? '#e9e4ee' : '#fffdf8');
  }
  lit(l: Light): void {
    applyLight(this.fur, l);
    for (const g of this.glossy) lightGloss(g, l);
    const a = new Color(l.key).lerp(new Color(l.sky), 0.45).multiplyScalar(0.62 + 0.24 * l.keyAmt);
    for (const e of this.eyes) e.light(l, a);
    this.whisker.color.multiplyScalar(1);
  }

  /** A hand strokes the fur at a point, moving in a direction. */
  pet(at: Vector3, move: Vector3): void {
    this.hand.copy(at);
    this.stroke.lerp(move.clone().clampLength(0, 1), 0.35);
    this.handOn = 0.35;
    this.purring = Math.min(1, this.purring + 0.05);
  }
  hop(): void {
    this.sp.hop.v = 3.4;
  }
  hello(): void {
    this.wave = 1.7;
  }
  flinch(): void {
    this.sp.earL.v = 9;
    this.sp.earR.v = -9;
    this.sp.hop.v = 1.6;
  }

  update(dt: number): void {
    if (!this.mesh) return;
    dt = Math.min(dt, 0.05);
    this.t += dt;
    const t = this.t,
      { sp, bones, rest } = this,
      calm = this.still ? 0 : 1,
      sit = this.pose === 'sit',
      walk = this.pose === 'walk',
      petted = this.handOn > 0;
    this.handOn -= dt;
    if (!petted) this.purring = Math.max(0, this.purring - dt * 0.5);
    const turn = (n: string, x: number, y = 0, z = 0) => {
      const b = bones[n];
      if (b) b.quaternion.copy(rest[n]!.q).multiply(q0.setFromEuler(e0.set(x, y, z)));
    };

    // where to look
    this.glance -= dt;
    const headPos = bones['head']!.getWorldPosition(v0);
    let want = this.look;
    if (this.target) want = v1.copy(this.target).sub(headPos).normalize();
    else if (this.glance < 0) {
      this.glance = 1.4 + Math.random() * 3.2;
      this.look.set((Math.random() - 0.5) * 1.1, (Math.random() - 0.45) * 0.5, 1).normalize();
    }
    const local = v2.copy(want).applyQuaternion(q0.copy(this.group.getWorldQuaternion(q1)).invert());
    let yaw = Math.atan2(local.x, Math.max(0.15, local.z)),
      pitch = -Math.asin(Math.max(-1, Math.min(1, local.y))),
      gx = yaw,
      gy = -pitch,
      roll = 0,
      open = 1,
      smile = 0,
      pupil = 0.42,
      earL = 0,
      earR = 0,
      lean = 0;
    yaw = Math.max(-0.75, Math.min(0.75, yaw * 0.62));
    pitch = Math.max(-0.4, Math.min(0.42, pitch * 0.6));
    gx = Math.max(-0.42, Math.min(0.42, gx - yaw));
    gy = Math.max(-0.32, Math.min(0.32, gy + pitch));
    const m = this.mood;
    if (m === 'happy') {
      smile = 1;
      open = 0;
      roll = Math.sin(t * 2.1) * 0.07 * calm;
      pitch = pitch * 0.4 - 0.07 + Math.sin(t * 4.2) * 0.025 * calm;
    }
    if (m === 'proud') {
      smile = 1;
      open = 0;
      pitch = -0.16;
    }
    if (m === 'away') {
      const peek = calm * Math.max(0, Math.sin(t * 0.55) - 0.82) * 5;
      yaw = 0.86 - peek * 0.55;
      pitch = -0.07;
      gx = 0.3 - peek * 0.75;
      gy = 0.08;
      open = 0.62 + peek * 0.4;
      pupil = 0.28;
      earL = 0.25;
      roll = -0.05;
    }
    if (m === 'puzzled') {
      roll = 0.3 + Math.sin(t * 0.9) * 0.05 * calm;
      pupil = 0.72;
      earR = 0.45;
      pitch -= 0.03;
    }
    if (m === 'listen') {
      pupil = 0.85;
      lean = 0.1;
      earL = earR = -0.14;
    }
    if (m === 'startled') {
      pupil = 1;
      earL = earR = 0.6;
    }
    if (m === 'asleep') {
      open = 0;
      smile = 0;
      yaw = 0;
      pitch = 0;
      earL = earR = 0.05;
    }
    if (petted && m !== 'asleep') {
      open = 0;
      smile = 1;
      const h = v1.copy(this.hand).sub(headPos);
      roll += Math.max(-0.22, Math.min(0.22, -h.x * 0.35));
      pitch -= 0.06;
    }
    // blinks and ear twitches at uneven moments
    this.blink -= dt;
    if (this.blink < 0) this.blink = Math.random() < 0.18 ? 0.32 : 2 + Math.random() * 4.5;
    if (this.blink < 0.13 && open > 0.3 && calm) open = 0;
    this.twitch -= dt;
    if (this.twitch < 0 && calm) {
      this.twitch = 2.5 + Math.random() * 6;
      (Math.random() < 0.5 ? sp.earL : sp.earR).v = 6.5;
    }
    const breath = Math.sin(t * (m === 'asleep' ? 1.35 : 2)) * calm,
      purr = this.purring * Math.sin(t * 95) * 0.0035 * calm;
    if (this.still) {
      sp.yaw.jump(yaw);
      sp.pitch.jump(pitch);
      sp.roll.jump(roll);
      sp.open.jump(open);
      sp.smile.jump(smile);
      sp.pupil.jump(pupil);
      sp.gx.jump(gx);
      sp.gy.jump(gy);
      sp.earL.jump(earL);
      sp.earR.jump(earR);
      sp.lean.jump(lean);
      sp.hop.jump(0);
      sp.fish.jump(m === 'happy' ? 1 : 0);
      sp.arm.jump(0);
      sp.low.jump(this.crouch);
    }
    const Y = sp.yaw.to(yaw, dt),
      P = sp.pitch.to(pitch, dt),
      R = sp.roll.to(roll, dt),
      O = Math.max(0, Math.min(1.08, sp.open.to(open, dt))),
      S = Math.max(0, Math.min(1, sp.smile.to(smile, dt))),
      PU = sp.pupil.to(pupil, dt),
      LE = sp.lean.to(lean, dt),
      GX = sp.gx.to(gx, dt),
      GY = sp.gy.to(gy, dt),
      hop = sp.hop.to(0, dt),
      low = sp.low.to(this.crouch, dt);

    turn('head', P + LE * 0.3, Y, R);
    const hb = bones['head']!;
    hb.position.copy(rest['head']!.p);
    hb.position.y += breath * 0.007 + purr + LE * -0.05;
    hb.position.z += LE * 0.5;
    turn('earL', -sp.earL.to(earL, dt) * 0.35, -sp.earL.x * 0.5, sp.earL.x * 0.42);
    turn('earR', -sp.earR.to(earR, dt) * 0.35, sp.earR.x * 0.5, -sp.earR.x * 0.42);
    for (const e of this.eyes) {
      v1.set(Math.sin(GX) * Math.cos(GY) - e.side * 0.05, Math.sin(GY), Math.cos(GX) * Math.cos(GY));
      e.set(O, S, PU, v1);
    }
    this.whiskers.forEach((w, i) => {
      const s = Math.sin(t * 1.7 + i) * 0.03 * calm + (petted ? 0.12 : 0) - LE * 0.8;
      w.rotation.y = (i % 8 < 4 ? 1 : -1) * s;
    });

    const chest = bones['chest'],
      hips = bones['hips'],
      belly = bones['belly'];
    if (belly) {
      belly.scale.set(1 + breath * 0.012, 1 + breath * 0.028, 1 + breath * 0.012);
      if (hips) hips.scale.setScalar(1 + breath * 0.008);
    }
    if (sit && chest) {
      chest.scale.set(1 + breath * 0.008, 1 + breath * 0.004, 1 + breath * 0.014);
      turn('chest', LE * 0.5 + 0.0, Y * 0.12, 0);
    }
    if (sit) {
      this.wave = Math.max(0, this.wave - dt);
      const up = sp.arm.to(this.wave > 0 ? 1 : 0, dt);
      turn('armR', -up * 1.95, 0, up * (0.35 + Math.sin(t * 13) * 0.22));
      const sw = m === 'away' ? 1.5 : m === 'happy' ? 1.7 : 1;
      for (let i = 1; i < 6; i++)
        turn(
          'tail' + i,
          Math.max(0, i - 3) * -0.05 * Math.sin(t * 1.5) * calm,
          Math.sin(t * 1.5 * (m === 'happy' ? 1.6 : 1) - i * 0.65) * 0.055 * sw * calm * (i / 3),
          Math.sin(t * 1.1 - i * 0.5) * 0.06 * calm * Math.max(0, i - 2),
        );
    }
    if (this.pose === 'sleep')
      for (let i = 3; i < 6; i++)
        turn('tail' + i, 0, Math.max(0, Math.sin(t * 0.5) - 0.7) * Math.sin(t * 6 - i) * 0.3 * calm, 0);
    if (walk) this.stride(dt, turn, breath, low);
    const bell = this.neck.getObjectByName('bell');
    if (bell)
      bell.rotation.set(
        Math.sin(t * 7) * 0.12 * (Math.abs(sp.speed.x) + Math.min(1, Math.abs(hop) * 3)) * calm,
        0,
        Math.sin(t * 5.5) * 0.18 * (Math.abs(sp.speed.x) * 0.8 + Math.min(1, Math.abs(hop) * 3)) * calm,
      );

    const f = sp.fish.to(m === 'happy' ? 1 : 0, dt);
    this.fish.visible = f > 0.02;
    this.fish.scale.setScalar(0.62 * Math.max(0.001, f));
    if (this.fishBone) this.fishBone.rotation.y = Math.sin(t * 9) * 0.38 * calm;
    this.mesh.position.y = Math.max(-0.06, hop * 0.5);
    const sq = hop < 0 ? 1 + hop * 0.35 : 1;
    this.mesh.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    const u = this.fur.uniforms;
    u['uTime']!.value = t;
    u['uWind']!.value = calm * (0.35 + Math.abs(sp.speed.x) * 0.9);
    (u['uHand']!.value as Vector4).set(this.hand.x, this.hand.y, this.hand.z, sp.press.to(petted ? 1 : 0, dt));
    (u['uStroke']!.value as Vector3).copy(this.stroke);
    this.stroke.multiplyScalar(Math.exp(-dt * 4));
  }

  private stride(
    dt: number,
    turn: (n: string, x: number, y?: number, z?: number) => void,
    breath: number,
    low: number,
  ): void {
    const s = this.sp.speed.to(this.walkSpeed, dt),
      a = Math.min(1, Math.abs(s)),
      run = Math.max(0, Math.min(1, Math.abs(s) - 1)),
      t = this.t,
      { bones, rest } = this;
    this.step += dt * (5.4 + run * 7) * s;
    const legs: [string, number, number][] = [
      ['hindL', 0, 1],
      ['foreL', 0.25 - run * 0.12, 0],
      ['hindR', 0.5 - run * 0.38, 1],
      ['foreR', 0.75 - run * 0.5, 0],
    ];
    for (const [n, off, hind] of legs) {
      const p = this.step + off * Math.PI * 2,
        sw = Math.sin(p) * (0.46 + run * 0.35) * a,
        lift = Math.max(0, Math.cos(p)) * (0.75 + run * 0.4) * a;
      turn(n, -sw + (hind ? -1 : 1) * low * 0.42 - lift * (hind ? 0.15 : 0.35), 0, 0);
      turn(n + '2', (hind ? 1 : 0.95) * lift + (hind ? 1 : -1) * low * 0.75, 0, 0);
    }
    const bob = Math.abs(Math.sin(this.step)) * 0.028 * a - low * 0.2;
    const hips = bones['hips']!,
      chest = bones['chest']!;
    hips.position.copy(rest['hips']!.p);
    chest.position.copy(rest['chest']!.p);
    hips.position.y += bob + breath * 0.004 + low * 0.03;
    chest.position.y += Math.abs(Math.cos(this.step)) * 0.028 * a - low * 0.24 + breath * 0.004;
    turn('chest', low * 0.1 + Math.sin(this.step * 2) * 0.03 * run, 0, Math.sin(this.step) * 0.035 * a);
    turn(
      'hips',
      -low * 0.12 + Math.sin(this.step * 2 + 1) * 0.06 * run,
      Math.sin(this.step) * 0.05 * a,
      Math.cos(this.step) * 0.04 * a,
    );
    for (let i = 0; i < 6; i++)
      turn(
        'tail' + i,
        -run * 0.12 + Math.sin(t * 2 - i * 0.6) * 0.035 + low * 0.14,
        0,
        Math.sin(t * (1.8 + low * 7) + this.step * 0.5 - i * 0.55) * (0.07 + low * 0.06 * i),
      );
  }
  dispose(): void {
    this.load++;
    this.mesh?.skeleton.dispose();
    this.fur.dispose();
    for (const g of this.glossy) g.dispose();
    this.line.dispose();
    this.whisker.dispose();
    this.group.traverse((o) => {
      if (o instanceof Mesh && !(o instanceof SkinnedMesh)) o.geometry.dispose();
    });
  }
}
const q0 = new Quaternion(),
  q1 = new Quaternion(),
  e0 = new Euler(),
  v0 = new Vector3(),
  v1 = new Vector3(),
  v2 = new Vector3();
export type { BufferAttribute };
