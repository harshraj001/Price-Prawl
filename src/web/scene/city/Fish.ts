import { type Camera, Group, Mesh, PlaneGeometry, type Scene } from 'three';
import type { ShaderMaterial, WebGLRenderer } from 'three';
import { FishBody } from '../cat/fish';
import { applyLight, type Light } from '../cat/light';
import { prepare } from '../prepare';
import { seenAt } from './view';

/** The orange fish that hangs over the lowest price. The cat catches it by standing there. */
export class Fish {
  readonly body = new Group();
  /** The roof it hangs over, in units, or null when no price is the lowest. */
  over: { x: number; y: number } | null = null;
  private readonly swimmer = new FishBody();
  private lift = 0;

  constructor(glow: ShaderMaterial) {
    const shine = new Mesh(new PlaneGeometry(2.6, 2.6), glow);
    shine.position.z = -0.25;
    shine.renderOrder = 4;
    this.swimmer.mesh.scale.setScalar(1.15);
    this.body.add(shine);
    this.body.visible = false;
  }
  async load(renderer: WebGLRenderer, camera: Camera, scene: Scene): Promise<void> {
    await prepare(renderer, this.swimmer.mesh, camera, scene);
    this.body.add(this.swimmer.mesh);
  }
  light(light: Light): void {
    applyLight(this.swimmer.skin, light);
  }
  /** `cat` is where the cat stands. On the wrong day of the right house it's in the fish's place, so that goes above its head. */
  update(time: number, across: number, show: boolean, cat: number | null): void {
    this.body.visible = show && !!this.over;
    if (!this.over) return;
    const high = cat !== null && Math.abs(cat - this.over.x) < 1.35 ? 1.55 : 0;
    this.lift = show ? this.lift + (high - this.lift) * 0.12 : high;
    this.body.position.set(
      ...seenAt(this.over.x, this.over.y + 0.62 + this.lift + Math.sin(time * 2) * 0.08, 0.42, across),
    );
    this.swimmer.mesh.rotation.y = Math.sin(time * 0.9) * 0.5;
    // it swims: the whole body swings a little, and the tail most
    const beat = Math.sin(time * 7);
    this.swimmer.bend({ head: 0, tail: 0, wrap: Math.sin(time * 7 + 1.2) * 0.25, flap: beat * 0.55 });
  }
  dispose(): void {
    this.swimmer.skin.dispose();
  }
}
