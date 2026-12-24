import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SkinnedMesh,
  Vector2,
  Vector3,
  WebGLRenderer,
  type ShaderMaterial,
  type Bone,
} from 'three';
import { Cat } from '../cat/Cat';
import { gloss, lightGloss } from '../cat/gloss';
import { loadModel } from '../cat/model';
import { breathe, prepare } from '../prepare';
import { build, type Festival, type Roof } from './build';
import { dice, Kit } from './kit';
import type { Sky } from './moods';
import { catLight } from './moods';
import { VIEW } from './view';
import { farMaterial, glowMaterial, shared, skyMaterial, solidMaterial, wallMaterial } from './shaders';

export interface CityData {
  roofs: Roof[];
  festivals: Festival[];
  seed: number;
  street?: boolean;
  kites?: number;
}
export { VIEW };
const BACK = -0.5,
  FRONT = 0.34; // on a wide roof the cat keeps back from the edge; beside a taller wall it walks along the ledge

/** The rooftops. Time runs left to right, and a taller building is a higher price. */
export class City {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera();
  readonly renderer: WebGLRenderer;
  cat: Cat | null = null;
  private coming: Promise<Cat> | null = null;
  still = false;
  W = 20;
  wide = 600;
  private high = 340;
  onStep: ((x: number) => void) | null = null;
  private readonly s = shared();
  private readonly wall = wallMaterial(this.s);
  private readonly solid = solidMaterial(this.s);
  private readonly farM = farMaterial(this.s);
  private readonly sky = skyMaterial(this.s);
  private readonly glow = glowMaterial();
  private readonly sun = new DirectionalLight();
  private readonly hemi = new HemisphereLight();
  private readonly amb = new AmbientLight('#ffffff', 0.25);
  private world = new Group();
  private data: CityData | null = null;
  private mood: Sky | null = null;
  private raf = 0;
  private last = 0;
  private t = 0;
  private dpr: number;
  private slow = 0;
  private count = 0;
  private readonly walker = new Group();
  private readonly shadow: Mesh;
  private readonly fish = new Group();
  private fishTail: Bone | null = null;
  private fishMat = gloss('fish', '#ff8a3c');
  private fishAt: [number, number] | null = null;
  showFish = true;
  private readonly kites: Group[] = [];
  private readonly birds: Bird[] = [];
  private readonly traffic: { g: Group; v: number; wait: number }[] = [];
  private x = 0;
  private z = BACK;
  private y = 0;
  private vy = 0;
  private goal = 0;
  private face = 1;
  private turn = 1;
  private run: { from: number; to: number; ms: number; t: number; end: () => void } | null = null;
  private grow = 1;
  private growing = false;
  private ready = false;
  private warming = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    opts: { dpr?: number } = {},
  ) {
    this.dpr = Math.min(opts.dpr ?? 2, devicePixelRatio || 1);
    const r = (this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    }));
    r.toneMapping = NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    const back = new Mesh(new PlaneGeometry(2, 2), this.sky);
    back.frustumCulled = false;
    back.renderOrder = -10;
    this.scene.add(back, this.sun, this.sun.target, this.hemi, this.amb, this.world, this.walker, this.fish);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    this.walker.visible = false;
    this.fish.visible = false;
    this.shadow = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ color: '#1a1020', transparent: true, opacity: 0.42, depthWrite: false }),
    );
    (this.shadow.material as MeshBasicMaterial).onBeforeCompile = (p) => {
      p.fragmentShader = p.fragmentShader
        .replace(
          '#include <opaque_fragment>',
          '#include <opaque_fragment>\ngl_FragColor.a *= smoothstep(1., .1, length(vSoft - .5) * 2.);',
        )
        .replace('#include <common>', '#include <common>\nvarying vec2 vSoft;');
      p.vertexShader = p.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vSoft;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoft = uv;');
    };
    this.shadow.rotation.x = -Math.PI / 2;
    this.walker.add(this.shadow);
    this.fish.add(sprite(this.glow, 2.6));
    // Phones take the graphics card away from sleeping tabs. Three.js puts everything back, and we draw it again
    canvas.addEventListener('webglcontextrestored', () => {
      r.shadowMap.needsUpdate = true;
      if (!this.running) this.draw(0);
    });
    void loadModel('fish')
      .then(async (m) => {
        const { root, bones, skeleton } = m.makeBones(),
          g = new SkinnedMesh(m.geometry.clone(), this.fishMat);
        g.add(root);
        g.bind(skeleton);
        g.frustumCulled = false;
        g.scale.setScalar(1.15);
        this.fishTail = bones['tail']!;
        await prepare(this.renderer, g, this.camera, this.scene);
        this.fish.add(g);
        this.draw(0);
      })
      .catch(() => {});
  }
  async addCat(coat: string, shells = 14): Promise<Cat> {
    this.coming ??= this.fetchCat(shells).catch((error: unknown) => {
      this.coming = null; // so the next page can try again
      throw error;
    });
    const cat = await this.coming;
    cat.dress(coat);
    return cat;
  }
  private async fetchCat(shells: number): Promise<Cat> {
    const cat = new Cat(shells);
    cat.group.scale.setScalar(0.84);
    await cat.setPose('walk');
    await prepare(this.renderer, cat.group, this.camera, this.scene);
    if (this.mood) cat.lit(catLight(this.mood));
    this.walker.add(cat.group);
    this.cat = cat;
    return cat;
  }

  paint(m: Sky): void {
    this.mood = m;
    const u = this.s;
    u.uHaze.value.set(m.haze);
    u.uSkyLow.value.set(m.low);
    u.uSkyMid.value.set(m.mid);
    u.uLit.value = m.lit;
    u.uNight.value = m.night ? 1 : 0;
    const k = this.sky.uniforms;
    (k['uTop']!.value as Color).set(m.top);
    (k['uSunC']!.value as Color).set(m.sun);
    (k['uCloud']!.value as Color).set(m.cloud);
    (k['uSunP']!.value as Vector3).set(m.sunX, m.sunY, m.sunR / VIEW.high);
    k['uStars']!.value = m.stars;
    this.sun.color.set(m.key);
    this.sun.intensity = m.keyAmt;
    this.hemi.color.set(m.fill);
    this.hemi.groundColor.set(m.bounce);
    this.hemi.intensity = m.night ? 1.5 : 2.35;
    this.amb.color.set(m.key);
    this.amb.intensity = m.night ? 0.25 : 0.4;
    this.glow.uniforms['uAmt']!.value = m.night ? 0.62 : 0.3;
    (this.farM.uniforms['uTint']!.value as Color)
      .set(m.top)
      .lerp(new Color(m.haze), 0.35)
      .multiplyScalar(m.night ? 0.55 : 0.62);
    (this.farM.uniforms['uSunCol']!.value as Color).set(m.sun);
    if (this.cat) this.cat.lit(catLight(m));
    lightGloss(this.fishMat, catLight(m));
    this.place();
    this.renderer.shadowMap.needsUpdate = true;
    this.draw(0);
  }
  private place(): void {
    const m = this.mood;
    if (!m) return;
    const side = m.sunX > 0.5 ? 1 : -1;
    this.sun.position.set(this.W / 2 + side * 13, 19, 15);
    this.sun.target.position.set(this.W / 2, 2, -1.5);
    this.sun.target.updateMatrixWorld();
    const c = this.sun.shadow.camera as OrthographicCamera,
      half = this.W / 2 + 3;
    c.left = -half;
    c.right = half;
    c.top = 11;
    c.bottom = -9;
    c.near = 1;
    c.far = 60;
    c.updateProjectionMatrix();
    (this.farM.uniforms['uSun']!.value as Vector2).set(m.sunX * this.W, VIEW.floor + m.sunY * VIEW.high + 1);
  }

  set(data: CityData, animate = false): void {
    this.data = data;
    this.measure();
    this.world.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
      if (o instanceof InstancedMesh) o.dispose();
    });
    this.scene.remove(this.world);
    this.world = new Group();
    this.scene.add(this.world);
    this.kites.length = this.birds.length = this.traffic.length = 0;
    const street = data.street !== false;
    const b = build(data.roofs, this.W, data.seed, data.festivals, {
      street,
      wide: (z) => (this.W * (VIEW.dist - z)) / VIEW.dist,
    });
    const add = (g: BufferGeometry, m: MeshLambertMaterial | ShaderMaterial, cast = true) => {
      const x = new Mesh(g, m);
      x.castShadow = cast;
      x.receiveShadow = cast;
      x.frustumCulled = false;
      this.world.add(x);
      return x;
    };
    add(b.walls.build(), this.wall);
    add(b.solid.build(), this.solid);
    add(b.far.build(), this.farM, false).renderOrder = -5;
    if (b.bulbs.length) {
      const im = new InstancedMesh(new PlaneGeometry(1, 1), this.glow, b.bulbs.length),
        M = new Matrix4();
      b.bulbs.forEach(([x, y, z, r], i) => im.setMatrixAt(i, M.makeScale(r * 1.5, r * 1.5, 1).setPosition(x, y, z)));
      im.frustumCulled = false;
      im.renderOrder = 5;
      this.world.add(im);
    }
    const low = data.roofs.find((r) => r.low);
    this.fishAt = low ? [((low.a + low.b) / 2) * this.W, low.y] : null;
    this.fish.visible = !!low && this.showFish;
    const d = dice(data.seed + 5);
    for (let i = 0; i < (data.kites ?? 2); i++) {
      const k = kite(['#ff5d8f', '#ffd23f', '#7be0c8', '#ff8a3c'][i % 4]!, d);
      k.position.set(this.W * [0.24, 0.58, 0.9, 0.42][i % 4]!, 7 + d() * 1.2, -4.5);
      k.userData = { x: k.position.x, y: k.position.y, p: d() * 9 };
      this.world.add(k);
      this.kites.push(k);
    }
    for (const p of b.perches.slice(0, 7)) {
      const n = 1 + ((d() * 2.4) | 0);
      for (let i = 0; i < n && this.birds.length < 8; i++) {
        const q = new Bird(p[0] + i * 0.26, p[1], p[2] - d() * 0.2, d());
        this.world.add(q.g);
        this.birds.push(q);
      }
    }
    if (street)
      for (let i = 0; i < 3; i++) {
        const g = i === 1 ? bus() : auto(i);
        const v = (i === 1 ? 1.5 : 2.1 + d()) * (i % 2 ? -1 : 1);
        g.position.set(d() * this.W, -0.08, i % 2 ? 1.3 : 2.05);
        g.scale.x = Math.sign(v);
        this.world.add(g);
        this.traffic.push({ g, v, wait: 0 });
      }
    this.place();
    this.grow = animate && !this.still ? 0 : 1;
    this.growing = this.grow < 1;
    this.y = this.roofAt(this.x);
    this.renderer.shadowMap.needsUpdate = true;
    if (this.ready) this.draw(0);
    else void this.warm();
  }
  private async warm(): Promise<void> {
    if (this.warming) return;
    this.warming = true;
    this.canvas.style.visibility = 'hidden';
    await breathe();
    await prepare(this.renderer, this.scene, this.camera);
    this.canvas.style.visibility = '';
    this.ready = true;
    this.draw(0);
  }
  private measure(): void {
    const w = (this.wide = this.canvas.clientWidth || 600),
      h = (this.high = this.canvas.clientHeight || 340);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.W = (VIEW.high * w) / h;
    const n = 4,
      k = n / VIEW.dist;
    this.camera.position.set(this.W / 2, VIEW.eye, VIEW.dist);
    this.camera.updateMatrixWorld();
    this.camera.projectionMatrix.makePerspective(
      (-this.W / 2) * k,
      (this.W / 2) * k,
      (VIEW.floor + VIEW.high - VIEW.eye) * k,
      (VIEW.floor - VIEW.eye) * k,
      n,
      70,
      this.camera.coordinateSystem,
    );
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.sky.uniforms['uAspect']!.value = w / h;
  }
  resize(): void {
    const ratio = this.x / this.W,
      g = this.goal / this.W;
    if (this.data) {
      this.measure();
      this.x = ratio * this.W;
      this.goal = g * this.W;
      this.set(this.data);
      this.onStep?.(this.catX);
    }
  }

  roofAt(x: number): number {
    const u = x / this.W;
    let y = 0;
    for (const r of this.data?.roofs ?? [])
      if (r.a * this.W <= x + 0.16 && r.b * this.W >= x - 0.16) y = Math.max(y, r.y);
    return y || this.data?.roofs.find((r) => u <= r.b)?.y || 3;
  }
  /** Where a spot over the roofs appears, in CSS pixels from the canvas's top left. */
  toPixels(x01: number, y: number): [number, number] {
    return [x01 * this.wide, (1 - (y - VIEW.floor) / VIEW.high) * this.high];
  }
  get catX(): number {
    return this.x / this.W;
  }
  get catTop(): number {
    return this.toPixels(this.x / this.W, this.y + 2.3)[1];
  }

  /** Lets the cat drop in at a place, 0 to 1 across. */
  enter(x01: number): void {
    this.x = this.goal = x01 * this.W;
    this.y = this.roofAt(this.x) + (this.still ? 0 : 1.6);
    this.vy = 0;
    this.walker.visible = true;
    this.face = -1;
  }
  leave(): void {
    this.walker.visible = false;
    this.run = null;
    if (!this.running) this.draw(0);
  }
  get awake(): boolean {
    return this.walker.visible;
  }
  goTo(x01: number): void {
    this.goal = Math.max(0.004, Math.min(0.996, x01)) * this.W;
    if (this.still || !this.cat) {
      this.x = this.goal;
      this.y = this.roofAt(this.x);
      this.draw(0);
      this.onStep?.(this.catX);
    }
  }
  dash(ms: number, end: () => void, from = 0.015, to = 0.985): void {
    this.enter(from);
    this.face = 1;
    this.turn = 1;
    this.y = this.roofAt(this.x);
    this.run = { from, to, ms, t: 0, end };
  }
  halt(): void {
    this.run = null;
    this.goal = this.x;
  }

  private step(dt: number): void {
    this.t += dt;
    this.s.uTime.value = this.t;
    if (this.growing) {
      this.grow = Math.min(1, this.grow + dt / 1.05);
      if (this.grow >= 1) this.growing = false;
      const e = 1 - (1 - this.grow) ** 3;
      this.world.position.y = -(1 - e) * 4.5;
      this.world.scale.y = 0.25 + 0.75 * e;
    } else {
      this.world.position.y = 0;
      this.world.scale.y = 1;
    }
    for (const k of this.kites) {
      const u = k.userData as { x: number; y: number; p: number };
      k.position.x = u.x + Math.sin(this.t * 0.42 + u.p) * 0.7;
      k.position.y = u.y + Math.sin(this.t * 0.63 + u.p * 2) * 0.32;
      k.rotation.z = Math.sin(this.t * 0.8 + u.p) * 0.22;
    }
    if (this.fishAt) {
      const [x, y] = this.fishAt,
        z = 0.42,
        near = this.walker.visible && Math.abs(this.x - x) < 0.5;
      const f = (VIEW.dist - z) / VIEW.dist;
      this.fish.position.set(
        this.W / 2 + (x - this.W / 2) * f,
        VIEW.eye + (y + 0.62 + Math.sin(this.t * 2) * 0.08 - VIEW.eye) * f,
        z,
      );
      this.fish.visible = this.showFish && !this.growing && !near;
      if (this.fish.children[1]) this.fish.children[1].rotation.y = Math.sin(this.t * 0.9) * 0.5;
      if (this.fishTail) this.fishTail.rotation.y = Math.sin(this.t * 7) * 0.35;
    }
    for (const v of this.traffic) {
      v.g.position.x += v.v * dt;
      if (v.v > 0 ? v.g.position.x > this.W + 3 : v.g.position.x < -3) {
        v.wait -= dt;
        if (v.wait < 0) {
          v.g.position.x = v.v > 0 ? -2.5 : this.W + 2.5;
          v.wait = 1 + Math.random() * 5;
        }
      }
      v.g.position.y = -0.08 + Math.abs(Math.sin(this.t * 11 + v.v)) * 0.008;
    }
    for (const b of this.birds) b.update(dt, this.t, this.walker.visible ? this.x : -99, this.y);
    const cat = this.cat;
    if (!cat || !this.walker.visible) return;
    const before = this.x;
    if (this.run) {
      const r = this.run;
      r.t += dt * 1000;
      const k = Math.min(1, r.t / r.ms);
      this.x = this.goal = (r.from + (r.to - r.from) * k) * this.W;
      this.face = 1;
      if (k >= 1) {
        this.run = null;
        r.end();
      }
    } else {
      const d = this.goal - this.x,
        step = d * (1 - Math.exp(-10 * dt)),
        max = 15 * dt;
      this.x += Math.max(-max, Math.min(max, step));
      if (Math.abs(d) > 0.06) this.face = d < 0 ? -1 : 1;
    }
    const speed = Math.abs(this.x - before) / Math.max(dt, 1e-4),
      ahead = this.roofAt(this.x + this.face * Math.min(0.55, speed * 0.05)),
      here = this.roofAt(this.x),
      ground = Math.max(here, ahead);
    this.vy += ((ground - this.y) * 260 - this.vy * 24) * dt;
    this.y += this.vy * dt;
    if (this.y < here - 0.03) {
      this.y = here - 0.03;
      this.vy = Math.max(0, this.vy);
    }
    this.turn += (this.face - this.turn) * (1 - Math.exp(-14 * dt));
    const beside = Math.max(this.roofAt(this.x - 0.95), this.roofAt(this.x + 0.95));
    this.z += ((beside > this.y + 0.35 ? FRONT : BACK) - this.z) * (1 - Math.exp(-9 * dt));
    if (this.still) this.z = beside > this.y + 0.35 ? FRONT : BACK;
    const f = (VIEW.dist - this.z) / VIEW.dist;
    this.walker.position.set(this.W / 2 + (this.x - this.W / 2) * f, VIEW.eye + (this.y - VIEW.eye) * f, this.z);
    cat.group.rotation.set(0, ((this.turn * Math.PI) / 2) * 0.86, 0);
    cat.group.rotation.z = Math.max(-0.35, Math.min(0.35, this.vy * 0.045)) * Math.sign(this.turn || 1);
    cat.walkSpeed = speed < 0.12 ? 0 : Math.min(2, 0.6 + speed * 0.16);
    cat.still = this.still;
    cat.target = this.goalLook;
    cat.update(dt);
    this.shadow.position.set(0, here - this.y + 0.012, 0);
    const lift = Math.max(0, this.y - here);
    this.shadow.scale.set(2.1 - lift * 0.5, 1.15 - lift * 0.3, 1);
    (this.shadow.material as MeshBasicMaterial).opacity = 0.42 / (1 + lift * 2.2);
    if (Math.abs(this.x - before) > 1e-4) this.onStep?.(this.catX);
  }
  /** A place for the small cat to look at, for example the fish. */
  goalLook: Vector3 | null = null;
  get fishSpot(): Vector3 {
    return this.fish.position;
  }

  draw(dt: number): void {
    if (!this.data || !this.ready) return;
    this.step(this.still ? 0 : dt);
    this.renderer.render(this.scene, this.camera);
  }
  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = (now - this.last) / 1000;
      this.last = now;
      this.watch(dt);
      this.draw(Math.min(dt, 0.05));
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  get running(): boolean {
    return this.raf !== 0;
  }
  private watch(dt: number): void {
    this.count++;
    if (this.count < 30 || dt > 0.2) return;
    this.slow = this.slow * 0.94 + (dt > 0.024 ? 0.06 : 0);
    if (this.slow > 0.6 && this.dpr > 0.8) {
      this.dpr = Math.max(0.8, this.dpr * 0.78);
      this.slow = 0;
      this.count = 0;
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(this.wide, this.high, false);
    }
  }
  dispose(): void {
    this.stop();
    this.cat?.dispose();
    this.scene.traverse((o) => {
      if (o instanceof Mesh && !(o instanceof SkinnedMesh)) o.geometry.dispose();
    });
    for (const m of [this.wall, this.solid, this.farM, this.sky, this.glow, this.fishMat]) m.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

const plain = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
function sprite(m: ShaderMaterial, s: number): Mesh {
  const x = new Mesh(new PlaneGeometry(s, s), m);
  x.position.z = -0.25;
  x.renderOrder = 4;
  return x;
}
function kite(color: string, d: () => number): Group {
  const g = new Group(),
    k = new Kit(),
    s = 0.62;
  k.sheet(
    [
      [0, -s * 1.15],
      [s * 0.8, 0.1],
      [0, 0.1],
    ],
    0,
    0,
    0,
    color,
  );
  k.sheet(
    [
      [0, -s * 1.15],
      [0, 0.1],
      [-s * 0.8, 0.1],
    ],
    0,
    0,
    0,
    '#fff3dc',
  );
  k.sheet(
    [
      [s * 0.8, 0.1],
      [0, s],
      [0, 0.1],
    ],
    0,
    0,
    0,
    '#fff3dc',
  );
  k.sheet(
    [
      [0, 0.1],
      [0, s],
      [-s * 0.8, 0.1],
    ],
    0,
    0,
    0,
    color,
  );
  k.rod([0, -s * 1.15, 0.01], [0, s, 0.01], 0.012, '#6b4a34');
  k.rod([-s * 0.8, 0.1, 0.01], [s * 0.8, 0.1, 0.01], 0.012, '#6b4a34');
  let p: [number, number, number] = [0, -s * 1.15, 0];
  for (let i = 1; i < 9; i++) {
    const q: [number, number, number] = [Math.sin(i * 1.1) * 0.11, -s * 1.15 - i * 0.17, 0];
    k.rod(p, q, 0.008, '#fff3dc');
    if (i % 2) {
      k.sheet(
        [
          [-0.09, 0.05],
          [0, 0],
          [-0.09, -0.05],
        ],
        q[0],
        q[1],
        0.01,
        color,
      );
      k.sheet(
        [
          [0.09, 0.05],
          [0.09, -0.05],
          [0, 0],
        ],
        q[0],
        q[1],
        0.01,
        color,
      );
    }
    p = q;
  }
  let a: [number, number, number] = [0, 0, 0];
  for (let i = 1; i <= 12; i++) {
    const t = i / 12,
      b: [number, number, number] = [-2.6 * t + d() * 0.02, -6.5 * t - 1.1 * Math.sin(t * Math.PI), 0.6 * t];
    k.rod(a, b, 0.0045, '#fff3dc');
    a = b;
  }
  const m = new Mesh(k.build(), plain);
  g.add(m);
  return g;
}
function auto(i: number): Group {
  const g = new Group(),
    k = new Kit(),
    y = 0.16;
  k.box(0, y, 0, 1.18, 0.34, 0.6, '#1f8a5b');
  k.box(0.52, y, 0, 0.3, 0.42, 0.5, '#1f8a5b', { tilt: 0 });
  k.box(-0.06, y + 0.72, 0, 1.12, 0.09, 0.64, '#f4c430');
  k.box(-0.56, y + 0.3, 0, 0.09, 0.46, 0.6, '#f4c430');
  k.box(0.46, y + 0.42, 0, 0.03, 0.34, 0.56, '#cfe7ea');
  for (const z of [-0.29, 0.29]) {
    k.rod([0.46, y + 0.38, z], [0.42, y + 0.74, z], 0.018, '#2b2b2b');
    k.rod([-0.12, y + 0.32, z], [-0.12, y + 0.74, z], 0.016, '#2b2b2b');
  }
  k.box(-0.3, y + 0.32, 0, 0.36, 0.16, 0.5, '#7a2f3a');
  k.ball(0.16, y + 0.56, 0.05, 0.1, '#8a5a3c');
  k.box(0.14, y + 0.3, 0.05, 0.18, 0.18, 0.24, '#8f9a5a');
  for (const [x, z] of [
    [-0.36, 0.3],
    [-0.36, -0.3],
    [0.54, 0],
  ] as const) {
    for (let q = 0; q < 10; q++) {
      const a = (q / 10) * Math.PI * 2;
      k.box(x + Math.cos(a) * 0.09, 0.13 + Math.sin(a) * 0.09 - 0.03, z, 0.07, 0.06, 0.07, '#1d1f22');
    }
    k.box(x, 0.09, z, 0.08, 0.08, 0.08, '#b9c0c2');
  }
  k.ball(0.7, y + 0.28, 0, 0.055, '#fff2c0', { extra: 2.4 });
  k.box(-0.61, y + 0.1, 0.2, 0.02, 0.07, 0.08, '#ff3b30', { extra: 1.4 });
  k.box(0.0, y + 0.14, 0.302, 0.5, 0.05, 0.004, i ? '#f4c430' : '#ffffff');
  g.add(new Mesh(k.build(), plainGlow));
  return g;
}
function bus(): Group {
  const g = new Group(),
    k = new Kit();
  k.box(0, 0.2, 0, 2.7, 1.08, 0.72, '#d32f2f');
  k.box(0, 0.2, 0, 2.74, 0.14, 0.75, '#fff4e0');
  k.box(0, 1.28, 0, 2.6, 0.07, 0.66, '#f5e9d6');
  for (let i = 0; i < 7; i++)
    k.box(-1.08 + i * 0.35, 0.74, 0.365, 0.28, 0.34, 0.01, i % 3 ? '#ffe3a6' : '#9fc6cf', {
      extra: i % 3 ? 0.55 : 0.05,
    });
  k.box(1.36, 0.66, 0, 0.02, 0.5, 0.62, '#bfe0e6');
  k.box(1.2, 0.22, 0.367, 0.24, 0.84, 0.01, '#7c1f22');
  for (const x of [-0.85, 0.85])
    for (const z of [-0.3, 0.3]) {
      for (let q = 0; q < 12; q++) {
        const a = (q / 12) * Math.PI * 2;
        k.box(x + Math.cos(a) * 0.13, 0.17 + Math.sin(a) * 0.13 - 0.035, z, 0.08, 0.07, 0.1, '#1d1f22');
      }
      k.box(x, 0.12, z, 0.11, 0.1, 0.11, '#b9c0c2');
    }
  for (const z of [-0.24, 0.24]) k.ball(1.38, 0.36, z, 0.055, '#fff2c0', { extra: 2.4 });
  k.box(-1.36, 0.3, 0.24, 0.02, 0.08, 0.1, '#ff3b30', { extra: 1.4 });
  k.box(0.1, 1.12, 0.366, 1.7, 0.09, 0.01, '#ffd23f', { extra: 0.4 });
  g.add(new Mesh(k.build(), plainGlow));
  return g;
}
const plainGlow = new MeshLambertMaterial({ vertexColors: true });
plainGlow.onBeforeCompile = (p) => {
  p.vertexShader = p.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float extra; varying float vGlow;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = max(0., extra);');
  p.fragmentShader = p.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGlow;')
    .replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;',
    );
};

/** A pigeon. It pecks about until the cat comes close. */
class Bird {
  readonly g = new Group();
  private readonly wings: Mesh[] = [];
  private air = 0;
  private readonly home: Vector3;
  private readonly dir: number;
  constructor(
    x: number,
    y: number,
    z: number,
    private readonly p: number,
  ) {
    this.home = new Vector3(x, y, z);
    this.dir = p < 0.5 ? -1 : 1;
    const k = new Kit(),
      c = p < 0.7 ? '#8b95a3' : '#f2efe8';
    k.ball(0, 0.12, 0, 0.085, c, { tall: 0.8 });
    k.ball(0.07, 0.21, 0, 0.045, p < 0.7 ? '#55707a' : c);
    k.box(-0.11, 0.09, 0, 0.13, 0.02, 0.06, '#5c6673');
    k.box(0.125, 0.2, 0, 0.035, 0.012, 0.012, '#e8a13c');
    k.box(0, 0, 0.02, 0.008, 0.06, 0.008, '#d86a4a');
    k.box(0, 0, -0.02, 0.008, 0.06, 0.008, '#d86a4a');
    this.g.add(new Mesh(k.build(), plain));
    for (const s of [-1, 1]) {
      const w = new BufferGeometry();
      w.setAttribute(
        'position',
        new Float32BufferAttribute([0.06, 0, 0, -0.07, 0, 0, -0.1, 0, s * 0.2, 0.02, 0, s * 0.22], 3),
      );
      w.setAttribute('normal', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      const col = p < 0.7 ? [0.32, 0.37, 0.44] : [0.85, 0.83, 0.78];
      w.setAttribute('color', new Float32BufferAttribute([...col, ...col, ...col, ...col], 3));
      w.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
      const m = new Mesh(w, plain);
      m.position.y = 0.15;
      this.wings.push(m);
      this.g.add(m);
    }
    this.g.position.copy(this.home);
    this.g.scale.set(this.dir * 1.25, 1.25, 1.25);
  }
  update(dt: number, t: number, catX: number, catY: number): void {
    const h = this.home;
    if (this.air <= 0 && Math.abs(catX - h.x) < 1.15 && Math.abs(catY - h.y) < 2) this.air = 0.001;
    if (this.air > 0) {
      this.air += dt;
      const a = this.air,
        back = 6.5;
      if (a < back) {
        const u = a / back,
          e = Math.sin(u * Math.PI);
        this.g.position.set(h.x + this.dir * Math.sin(u * Math.PI * 2) * 2.6 * e, h.y + e * 3.6, h.z - e * 2.5);
      } else if (Math.abs(catX - h.x) > 1.8) {
        this.air = 0;
        this.g.position.copy(h);
      } else this.air = back - 0.4;
      const f = Math.sin(t * 26 + this.p * 9) * 0.95;
      this.wings[0]!.rotation.x = f;
      this.wings[1]!.rotation.x = -f;
      this.g.rotation.z = 0.15;
    } else {
      this.wings[0]!.rotation.x = 1.45;
      this.wings[1]!.rotation.x = -1.45;
      this.g.rotation.z = Math.sin(t * 2.2 + this.p * 20) > 0.6 ? -0.5 + Math.sin(t * 14) * 0.12 : 0;
    }
  }
}
