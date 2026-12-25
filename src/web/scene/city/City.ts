import {
  AmbientLight,
  type BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SkinnedMesh,
  WebGLRenderer,
} from 'three';
import { play } from '../../lib/speaker';
import { Cat } from '../cat/Cat';
import { loadModel } from '../cat/model';
import { growStrands } from '../cat/strands';
import { breathe, prepare } from '../prepare';
import { Bird } from './Bird';
import { build, type Festival, type Roof } from './build';
import { Fish } from './Fish';
import { Kite } from './Kite';
import { type Dice, dice, type Place } from './kit';
import { catLight, type Sky } from './moods';
import { Mist } from './Mist';
import type { Moving } from './moving';
import type { Bulb } from './props';
import { farMaterial, glowMaterial, shared, solidMaterial } from './shaders';
import { signMaterial } from './signs';
import { skyMaterial } from './sky';
import { traffic } from './traffic';
import { FISH_UP, RUN, VIEW } from './view';
import { type Ground, Walker } from './Walker';
import { wallMaterial } from './walls';

export interface CityData {
  roofs: Roof[];
  festivals: Festival[];
  /** Where the days of the lowest price begin and end, from 0 to 1. The cat has the fish from anywhere there. */
  lowest?: [from: number, to: number];
  /** Decides everything that isn't a price: colours, windows, what's on the roofs. */
  seed: number;
  /** Shops, a road and traffic below. True unless it's switched off. */
  street?: boolean;
  kites?: number;
  /** Hides what's ahead of the cat, until `liftMist`. */
  mist?: boolean;
}

/** Where kites fly, from 0 to 1 across. */
const KITES = [
  { color: '#ff5d8f', at: 0.24 },
  { color: '#ffd23f', at: 0.58 },
  { color: '#7be0c8', at: 0.8 },
  { color: '#ff8a3c', at: 0.42 },
  { color: '#ff5d8f', at: 0.1 },
  { color: '#7be0c8', at: 0.72 },
];
/** How long houses take to grow out of the ground, in seconds. */
const GROWING = 1.05;

/** The rooftops. Time runs left to right, and a taller building is a higher price. */
export class City implements Ground {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera();
  readonly renderer: WebGLRenderer;
  still = false;
  showFish = true;
  /** Whether the cat was at the fish a moment ago. Null on a street where it hasn't walked yet. */
  private had: boolean | null = null;
  onStep: ((x: number) => void) | null = null;
  /** How many units wide the view is. */
  across = 20;
  /** The size of the canvas in CSS pixels. */
  wide = 600;
  private high = 340;
  private sharpness: number;

  private readonly shared = shared();
  private readonly wall = wallMaterial(this.shared);
  private readonly solid = solidMaterial(this.shared);
  private readonly signs = signMaterial(this.shared);
  private readonly net = solidMaterial(this.shared);
  private readonly far = farMaterial(this.shared);
  private readonly sky = skyMaterial(this.shared);
  private readonly glow = glowMaterial();
  private readonly sun = new DirectionalLight();
  private readonly fill = new HemisphereLight();
  private readonly ambient = new AmbientLight('#ffffff', 0.25);

  /** Everything that belongs to one street. A new street gets a new one. */
  private world = new Group();
  private moving: Moving[] = [];
  private readonly walker = new Walker(this);
  private readonly fish = new Fish(this.glow);
  private readonly mist = new Mist(this.shared, this.sky.uniforms['uCloud']!);
  private coming: Promise<Cat> | null = null;
  /** Someone asked for the cat to get ready, but the houses are still growing. */
  private expected = false;

  private data: CityData | null = null;
  private mood: Sky | null = null;
  private time = 0;
  /** Where the lowest price begins and ends, in units. */
  private lowest: [from: number, to: number] = [0, 0];
  /** How far houses have grown, from 0 to 1. */
  private grown = 1;
  private frame = 0;
  private last = 0;
  private slow = 0;
  private frames = 0;
  private ready = false;
  private warming: Promise<void> | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    { dpr = 2 }: { dpr?: number } = {},
  ) {
    this.sharpness = Math.min(dpr, devicePixelRatio || 1);
    const renderer = (this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    }));
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false; // buildings don't move, so their shadows are drawn once
    const { shadow } = this.sun;
    this.sun.castShadow = true;
    shadow.mapSize.set(2048, 2048);
    shadow.bias = -0.0006;
    shadow.normalBias = 0.03;
    shadow.radius = 2.5;

    Object.assign(this.net, { transparent: true, opacity: 0.7, depthWrite: false });
    const back = new Mesh(new PlaneGeometry(2, 2), this.sky);
    back.frustumCulled = false;
    back.renderOrder = -10;
    this.scene.add(back, this.sun, this.sun.target, this.fill, this.ambient);
    this.scene.add(this.world, this.walker.body, this.fish.body, this.mist.body);
    // Phones take the graphics card away from sleeping tabs. Three.js puts everything back, and we draw it again
    canvas.addEventListener('webglcontextrestored', () => {
      renderer.shadowMap.needsUpdate = true;
      if (!this.running) this.draw(0);
    });
    this.fish.body.scale.setScalar(1.35);
    void this.fish.load(renderer, this.camera, this.scene).then(
      () => this.draw(0),
      () => {}, // the street is fine without it
    );
  }

  get cat(): Cat | null {
    return this.walker.cat;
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
    loadModel('walk').catch(() => {}); // on its way while the fur is made
    await growStrands();
    const cat = new Cat(shells);
    cat.group.scale.setScalar(0.84);
    await cat.setPose('walk');
    await prepare(this.renderer, cat.group, this.camera, this.scene);
    if (this.mood) cat.lit(catLight(this.mood));
    this.walker.body.add(cat.group);
    this.walker.cat = cat;
    return cat;
  }

  /** Sets the time of day and the weather. */
  paint(mood: Sky): void {
    this.mood = mood;
    const { shared, sky, far, sun, fill, ambient } = this,
      { night } = mood;
    shared.uHaze.value.set(mood.haze);
    shared.uSkyLow.value.set(mood.low);
    shared.uSkyMid.value.set(mood.mid);
    shared.uLit.value = mood.lit;
    shared.uNight.value = night ? 1 : 0;
    sky.uniforms['uTop']!.value.set(mood.top);
    sky.uniforms['uSunColor']!.value.set(mood.sun);
    sky.uniforms['uCloud']!.value.set(mood.cloud);
    sky.uniforms['uSun']!.value.set(mood.sunX, mood.sunY, mood.sunR / VIEW.high);
    sky.uniforms['uStars']!.value = mood.stars;
    far.uniforms['uTint']!.value.set(mood.top)
      .lerp(new Color(mood.haze), 0.35)
      .multiplyScalar(night ? 0.55 : 0.62);
    far.uniforms['uSunColor']!.value.set(mood.sun);
    this.glow.uniforms['uAmt']!.value = night ? 0.62 : 0.3;

    sun.color.set(mood.key);
    sun.intensity = mood.keyAmt;
    fill.color.set(mood.fill);
    fill.groundColor.set(mood.bounce);
    fill.intensity = night ? 1.5 : 2.35;
    ambient.color.set(mood.key);
    ambient.intensity = night ? 0.25 : 0.4;
    this.cat?.lit(catLight(mood));
    this.fish.light(catLight(mood));
    this.placeSun();
    this.draw(0);
  }
  private placeSun(): void {
    const { mood, sun, across } = this;
    if (!mood) return;
    const side = mood.sunX > 0.5 ? 1 : -1;
    sun.position.set(across / 2 + side * 13, 19, 15);
    sun.target.position.set(across / 2, 2, -1.5);
    sun.target.updateMatrixWorld();
    const { camera } = sun.shadow;
    camera.right = across / 2 + 3;
    camera.left = -camera.right;
    camera.top = 11;
    camera.bottom = -9;
    camera.near = 1;
    camera.far = 60;
    camera.updateProjectionMatrix();
    this.far.uniforms['uSun']!.value.set(mood.sunX * across, VIEW.floor + mood.sunY * VIEW.high + 1);
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Builds a new street, and lets it grow out of the ground if asked. */
  set(data: CityData, animate = false): void {
    if (!data.mist) this.mist.clear();
    else if (data !== this.data) this.mist.close(); // the same street again keeps what's been seen of it
    this.data = data;
    this.measure();
    this.clear();
    const { across } = this,
      street = data.street !== false,
      built = build(data.roofs, across, data.seed, data.festivals, {
        street,
        wide: (z) => (across * (VIEW.dist - z)) / VIEW.dist,
      });
    this.add(built.walls.build(), this.wall);
    this.add(built.solid.build(), this.solid);
    this.add(built.signs.build(), this.signs).castShadow = false;
    const net = this.add(built.net.build(), this.net);
    net.castShadow = false;
    net.visible = net.geometry.index!.count > 0;
    this.add(built.far.build(), this.far, false).renderOrder = -5;
    this.shine(built.bulbs);
    this.bringLife(data, built.perches, street);
    this.hangFish(data);

    this.placeSun();
    this.grown = animate && !this.still ? 0 : 1;
    this.stretchWorld();
    this.walker.land();
    if (this.ready) this.draw(0);
    else void this.warm();
  }
  /** Over the middle of the lowest house. */
  private hangFish({ roofs, lowest }: CityData): void {
    const low = roofs.find((roof) => roof.low);
    this.fish.over = null;
    if (!low) return;
    this.fish.over = { x: ((low.a + low.b) / 2) * this.across, y: low.y + FISH_UP - 0.62 }; // it adds that much itself
    const [from, to] = lowest ?? [low.a, low.b];
    this.lowest = [from * this.across, to * this.across];
    this.had = null;
  }
  private clear(): void {
    this.world.traverse((thing) => {
      if (thing instanceof Mesh) thing.geometry.dispose();
      if (thing instanceof InstancedMesh) thing.dispose();
    });
    this.scene.remove(this.world);
    this.world = new Group();
    this.scene.add(this.world);
  }
  private add(shape: BufferGeometry, material: Material, shadows = true): Mesh {
    const mesh = new Mesh(shape, material);
    mesh.castShadow = mesh.receiveShadow = shadows;
    mesh.frustumCulled = false;
    this.world.add(mesh);
    return mesh;
  }
  private shine(bulbs: Bulb[]): void {
    if (!bulbs.length) return;
    const shines = new InstancedMesh(new PlaneGeometry(1, 1), this.glow, bulbs.length),
      matrix = new Matrix4();
    bulbs.forEach(([x, y, z, size], i) =>
      shines.setMatrixAt(i, matrix.makeScale(size * 1.5, size * 1.5, 1).setPosition(x, y, z)),
    );
    shines.frustumCulled = false;
    shines.renderOrder = 5;
    this.world.add(shines);
  }
  /** Kites, pigeons and traffic. */
  private bringLife({ seed, kites = 2, roofs, festivals }: CityData, perches: Place[], street: boolean): void {
    const random: Dice = dice(seed + 5),
      { across } = this,
      low = roofs.find((roof) => roof.low),
      // Not behind the fish, nor behind the name of a festival
      busy = [...festivals, ...(low ? [low] : [])].map(({ a, b }) => (a + b) / 2),
      clear = (at: number) => busy.every((place) => Math.abs(place - at) * across > 3.2),
      free = KITES.filter(({ at }) => clear(at)),
      flying = (across < 18 && free.length < kites ? free : [...free, ...KITES.filter(({ at }) => !clear(at))])
        .slice(0, kites)
        .map(({ color, at }) => new Kite(color, across * at, 6.8, random, across)),
      birds: Bird[] = [];
    for (const [x, y, z] of perches.slice(0, 7)) {
      const together = 1 + ((random() * 2.4) | 0);
      for (let i = 0; i < together && birds.length < 8; i++)
        birds.push(new Bird(x + i * 0.26, y, z - random() * 0.2, random()));
    }
    this.moving = [...flying, ...birds, ...(street ? traffic(across, random) : [])];
    this.world.add(...this.moving.map((thing) => thing.body));
  }
  /** Gets the shaders ready. Nothing is shown before that. */
  warm(): Promise<void> {
    return (this.warming ??= this.getShaders());
  }
  private async getShaders(): Promise<void> {
    this.canvas.style.visibility = 'hidden';
    await breathe();
    await prepare(this.renderer, this.scene, this.camera);
    this.canvas.style.visibility = '';
    this.ready = true;
    this.draw(0);
  }

  /** Fits the camera to the canvas. It's shifted rather than turned, so a roof's height is always its price. */
  private measure(): void {
    this.wide = this.canvas.clientWidth || 600;
    this.high = this.canvas.clientHeight || 340;
    this.renderer.setPixelRatio(this.sharpness);
    this.renderer.setSize(this.wide, this.high, false);
    this.across = (VIEW.high * this.wide) / this.high;
    this.sky.uniforms['uAspect']!.value = this.wide / this.high;
    const { camera } = this,
      near = VIEW.dist - 14,
      scale = near / VIEW.dist;
    camera.position.set(this.across / 2, VIEW.eye, VIEW.dist);
    camera.updateMatrixWorld();
    camera.projectionMatrix.makePerspective(
      (-this.across / 2) * scale,
      (this.across / 2) * scale,
      (VIEW.floor + VIEW.high - VIEW.eye) * scale,
      (VIEW.floor - VIEW.eye) * scale,
      near,
      VIEW.dist + 40,
      camera.coordinateSystem,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  resize(): void {
    if (!this.data) return;
    const { walker, across: before } = this;
    this.measure();
    walker.x = (walker.x / before) * this.across;
    walker.goal = (walker.goal / before) * this.across;
    this.set(this.data);
    this.onStep?.(this.catX);
  }

  roofAt(x: number): number {
    const roofs = this.data?.roofs ?? [],
      { across } = this;
    let y = 0;
    for (const roof of roofs) if (roof.a * across <= x + 0.16 && roof.b * across >= x - 0.16) y = Math.max(y, roof.y); // a paw's width around it
    return y || roofs.find((roof) => x / across <= roof.b)?.y || 3;
  }
  /** Where a spot over the roofs appears, in CSS pixels from the canvas's top left. x goes from 0 to 1. */
  toPixels(x: number, y: number): [number, number] {
    return [x * this.wide, (1 - (y - VIEW.floor) / VIEW.high) * this.high];
  }
  /** Where the cat is, from 0 to 1. */
  get catX(): number {
    return this.walker.x / this.across;
  }
  /** The top of its ears, in CSS pixels. */
  get catTop(): number {
    return this.toPixels(0, this.walker.y + 2.3)[1];
  }

  /** Lets the cat drop in at a place, from 0 to 1. */
  enter(x: number): void {
    this.walker.still = this.still;
    this.walker.enter(x * this.across);
  }
  leave(): void {
    this.expected = false;
    this.walker.leave();
    if (!this.running) this.draw(0);
  }
  goTo(x: number): void {
    this.walker.goal = Math.max(0.004, Math.min(0.996, x)) * this.across;
    if (!this.still && this.cat) return;
    this.walker.jump();
    this.draw(0);
    this.onStep?.(this.catX);
  }
  getReady(): void {
    this.expected = true;
    if (!this.running) this.draw(0);
  }
  dash(ms: number, end: () => void): void {
    this.expected = false;
    this.walker.dash(ms, end);
  }
  pounce(): void {
    this.walker.pounce();
  }
  liftMist(): void {
    this.mist.lift();
  }

  private step(dt: number): void {
    const { walker } = this;
    this.time += dt;
    this.shared.uTime.value = this.time;
    if (this.grown < 1) this.grow(dt);
    else if (this.expected) {
      this.expected = false;
      walker.getReady();
    }

    for (const thing of this.moving) thing.update(dt, this.time, walker.here ? walker : null);
    const [from, to] = this.lowest,
      caught = walker.here && walker.x > from && walker.x < to; // on that roof, and not beside it
    this.fish.update(
      this.time,
      this.across,
      this.showFish && this.grown === 1 && !caught,
      this.data?.mist && walker.here ? walker.x : null,
    );
    if (walker.cat) walker.cat.carries = caught && this.showFish;
    if (walker.here) {
      if (caught && this.had === false && this.showFish) play('fish');
      this.had = caught;
    }
    walker.still = this.still;
    if (walker.update(dt)) this.onStep?.(this.catX);
    this.mist.update(dt, walker.here ? this.catX : RUN.from, this.across / VIEW.high, this.still);
  }
  private grow(dt: number): void {
    this.grown = this.still ? 1 : Math.min(1, this.grown + dt / GROWING);
    this.stretchWorld();
    // shadows have to grow too, but every third frame is enough while it's all moving
    if (this.grown === 1 || this.frames % 3 === 0) this.renderer.shadowMap.needsUpdate = true;
  }
  private stretchWorld(): void {
    const up = 1 - (1 - this.grown) ** 3;
    this.world.position.y = -(1 - up) * 4.5;
    this.world.scale.y = 0.25 + 0.75 * up;
  }
  draw(dt: number): void {
    if (!this.data || !this.ready) return;
    this.step(this.still ? 0 : dt);
    this.renderer.render(this.scene, this.camera);
  }
  get running(): boolean {
    return this.frame !== 0;
  }
  start(): void {
    if (this.running) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      const dt = (now - this.last) / 1000;
      this.last = now;
      this.easeOff(dt);
      this.draw(Math.min(dt, 0.05));
    };
    this.frame = requestAnimationFrame(loop);
  }
  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
  /** Draws fewer pixels when most frames come late, so that slow phones stay smooth. */
  private easeOff(dt: number): void {
    this.frames++;
    if (this.frames < 30 || dt > 0.2 || this.grown < 1) return;
    this.slow = this.slow * 0.94 + (dt > 0.024 ? 0.06 : 0);
    if (this.slow < 0.6 || this.sharpness <= 0.8) return;
    this.sharpness = Math.max(0.8, this.sharpness * 0.78);
    this.slow = 0;
    this.frames = 0;
    this.renderer.setPixelRatio(this.sharpness);
    this.renderer.setSize(this.wide, this.high, false);
  }

  dispose(): void {
    this.stop();
    this.cat?.dispose();
    this.fish.dispose();
    this.mist.dispose();
    this.scene.traverse((thing) => {
      if (thing instanceof Mesh && !(thing instanceof SkinnedMesh)) thing.geometry.dispose();
    });
    for (const material of [this.wall, this.solid, this.signs, this.net, this.far, this.sky, this.glow])
      material.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
