import { Group, type Material, Mesh, SphereGeometry, TorusGeometry } from 'three';
import type { Coat } from './coats';
import { gloss } from './gloss';
import { applyLight, type Light } from './light';

/** A collar with a golden bell. */
export class Collar {
  readonly body = new Group();
  readonly bell = new Group();
  private readonly cloth = gloss('cloth', '#d3145c');
  private readonly gold = gloss('metal', '#ffc23a');

  constructor(ink: Material) {
    const ring = new Mesh(new TorusGeometry(0.44, 0.05, 14, 64), this.cloth);
    ring.rotation.x = Math.PI / 2 + 0.3;
    ring.scale.set(1, 0.94, 0.95);

    const ball = new Mesh(new SphereGeometry(0.082, 28, 20), this.gold),
      slot = new Mesh(new TorusGeometry(0.0815, 0.0075, 8, 40), ink),
      hoop = new Mesh(new TorusGeometry(0.028, 0.009, 8, 20), this.gold),
      hole = new Mesh(new SphereGeometry(0.014, 10, 8), ink);
    slot.rotation.x = Math.PI / 2;
    slot.position.y = -0.012;
    hoop.position.y = 0.092;
    hole.position.set(0, -0.012, 0.079);
    this.bell.add(ball, slot, hoop, hole);
    this.bell.position.set(0, -0.235, 0.47);
    this.body.add(ring, this.bell);
  }
  dress(coat: Coat): void {
    this.cloth.uniforms['uColor']!.value.set(coat.collar);
  }
  light(light: Light): void {
    applyLight(this.cloth, light);
    applyLight(this.gold, light);
  }
  get materials(): Material[] {
    return [this.cloth, this.gold];
  }
}
