import { type Bone, type Camera, Group, Mesh, PlaneGeometry, type Scene, SkinnedMesh } from 'three';
import type { ShaderMaterial, WebGLRenderer } from 'three';
import { applyLight, type Light } from '../cat/light';
import { gloss } from '../cat/gloss';
import { loadModel } from '../cat/model';
import { prepare } from '../prepare';
import { seenAt } from './view';

/** The orange fish that hangs over the lowest price. The cat catches it by standing there. */
export class Fish {
  readonly body = new Group();
  /** The roof it hangs over, in units, or null when no price is the lowest. */
  over: { x: number; y: number } | null = null;
  private readonly skin = gloss('fish', '#ff8a3c');
  private swimmer: SkinnedMesh | null = null;
  private tail: Bone | null = null;

  constructor(glow: ShaderMaterial) {
    const shine = new Mesh(new PlaneGeometry(2.6, 2.6), glow);
    shine.position.z = -0.25;
    shine.renderOrder = 4;
    this.body.add(shine);
    this.body.visible = false;
  }
  async load(renderer: WebGLRenderer, camera: Camera, scene: Scene): Promise<void> {
    const model = await loadModel('fish'),
      { root, bones, skeleton } = model.makeBones(),
      swimmer = new SkinnedMesh(model.geometry.clone(), this.skin);
    swimmer.add(root);
    swimmer.bind(skeleton);
    swimmer.frustumCulled = false;
    swimmer.scale.setScalar(1.15);
    await prepare(renderer, swimmer, camera, scene);
    this.swimmer = swimmer;
    this.tail = bones['tail']!;
    this.body.add(swimmer);
  }
  light(light: Light): void {
    applyLight(this.skin, light);
  }
  update(time: number, across: number, show: boolean): void {
    this.body.visible = show && !!this.over;
    if (!this.over) return;
    this.body.position.set(...seenAt(this.over.x, this.over.y + 0.62 + Math.sin(time * 2) * 0.08, 0.42, across));
    if (this.swimmer) this.swimmer.rotation.y = Math.sin(time * 0.9) * 0.5;
    if (this.tail) this.tail.rotation.y = Math.sin(time * 7) * 0.35;
  }
  dispose(): void {
    this.skin.dispose();
  }
}
