import { NeutralToneMapping, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { Cat, type Pose } from './Cat';
import type { Light } from './light';
import type { Mood } from './moods';
import { prepare } from '../prepare';

export { growStrands } from './strands';
export { loadModel } from './model';

export interface Framing {
  /** Height of the view in cat units. */ height: number;
  /** Where the ground sits, 0 at the bottom of the canvas, 1 at the top. */ ground: number;
  /** Side to side offset. */ x: number;
  yaw: number;
  /** Camera height over the ground. */ eye: number;
}
export const FRAMES: Record<Pose, Framing> = {
  sit: { height: 3.1, ground: 0.06, x: 0.14, yaw: -0.16, eye: 1.55 },
  sleep: { height: 2.55, ground: 0.17, x: 0.02, yaw: 0.16, eye: 1.7 },
  walk: { height: 3.3, ground: 0.09, x: 0.12, yaw: 0.95, eye: 1.4 },
};

let able: boolean | undefined;
/** Can this device draw the cat smoothly? If not, the page shows a picture of it. Asking takes a moment, so the answer is kept. */
export const canDraw = (): boolean => (able ??= tryDrawing());
function tryDrawing(): boolean {
  try {
    const c = document.createElement('canvas'),
      gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    const ok = !!gl && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) >= 4;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok && 'DecompressionStream' in window;
  } catch {
    return false;
  }
}

/** One cat on its own see-through canvas. */
export class CatStage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(22, 1, 0.5, 60);
  readonly renderer: WebGLRenderer;
  readonly cat: Cat;
  frame: Framing = FRAMES.sit;
  onFirst: (() => void) | null = null;
  private raf = 0;
  private last = 0;
  private ready = false;
  private slow = 0;
  private count = 0;
  private dpr: number;
  private readonly ray = new Raycaster();
  private readonly lastHand = new Vector3();
  constructor(
    readonly canvas: HTMLCanvasElement,
    opts: { shells?: number; dpr?: number } = {},
  ) {
    const small = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
    this.dpr = opts.dpr ?? Math.min(2, Math.max(1.6, devicePixelRatio || 1)); // fine fur needs more pixels than plain screens have

    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setClearColor(0, 0);
    this.cat = new Cat(opts.shells ?? (small ? 16 : 24));
    this.scene.add(this.cat.group);
    this.resize();
  }
  async show(pose: Pose, mood: Mood): Promise<void> {
    this.cat.mood = mood;
    this.frame = FRAMES[pose];
    if (!this.cat.ready || this.cat.pose !== pose) await this.cat.setPose(pose);
    this.cat.mood = mood;
    this.resize();
    if (!this.ready) {
      await prepare(this.renderer, this.scene, this.camera);
      this.ready = true;
      this.onFirst?.();
    }
    this.draw(0);
  }
  light(l: Light): void {
    this.cat.lit(l);
  }
  resize(): void {
    const w = this.canvas.clientWidth || 300,
      h = this.canvas.clientHeight || 300,
      f = this.frame;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    const c = this.camera,
      dist = f.height / 2 / Math.tan((c.fov * Math.PI) / 360);
    c.aspect = w / h;
    const mid = f.height * (0.5 - f.ground);
    c.position.set(f.x, mid + (f.eye - mid) * 0.6, dist);
    c.lookAt(f.x, mid, 0);
    c.updateProjectionMatrix();
    this.cat.group.rotation.y = f.yaw;
  }
  draw(dt: number): void {
    if (!this.ready) return;
    this.cat.update(dt);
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
      this.draw(dt);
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
  /** If frames come too slowly, draw fewer pixels rather than stutter. */
  private watch(dt: number): void {
    this.count++;
    if (this.count < 20 || dt > 0.2) return;
    this.slow = this.slow * 0.94 + (dt > 0.024 ? 0.06 : 0);
    if (this.slow > 0.6 && this.dpr > 0.8) {
      this.dpr = Math.max(0.8, this.dpr * 0.78);
      this.slow = 0;
      this.count = 0;
      this.resize();
    }
  }
  /** Turns a point on the screen into a place for the cat to look at. */
  lookAt(clientX: number, clientY: number): void {
    const r = this.canvas.getBoundingClientRect(),
      u = this.frame.height / r.height;
    this.cat.target = new Vector3(
      this.frame.x + (clientX - (r.left + r.width / 2)) * u,
      this.frame.height * (0.5 - this.frame.ground) - (clientY - (r.top + r.height / 2)) * u,
      3.4,
    );
  }
  /** Strokes the cat under the pointer. Returns false when the pointer isn't on the cat. */
  stroke(clientX: number, clientY: number): boolean {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(
      new Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2),
      this.camera,
    );
    const hit = new Vector3(),
      p = new Plane(new Vector3(0, 0, 1), -0.55);
    if (!this.ray.ray.intersectPlane(p, hit)) return false;
    const low = this.cat.pose === 'sleep';
    const on = low
      ? Math.hypot(hit.x / 1.35, (hit.y - 0.5) / 0.75) < 1
      : Math.hypot(hit.x / 0.95, (hit.y - 1.25) / 1.4) < 1;
    if (!on) return false;
    const move = hit.clone().sub(this.lastHand);
    if (move.length() > 0.6) move.set(0, 0, 0);
    this.lastHand.copy(hit);
    this.cat.pet(hit, move.multiplyScalar(9));
    return true;
  }
  dispose(): void {
    this.stop();
    this.cat.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
