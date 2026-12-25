import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { Kit } from './kit';
import type { Moving } from './moving';
import { plain } from './shaders';

/** How long a scared pigeon stays in the air, in seconds. */
const FLIGHT = 6.5;

/** A pigeon. It pecks about until the cat comes close. */
export class Bird implements Moving {
  readonly body = new Group();
  private readonly home: Vector3;
  private readonly wings: [Mesh, Mesh];
  /** Which way it looks, and flies. */
  private readonly side: 1 | -1;
  /** Seconds since it took off, or 0 when it's sitting. */
  private flying = 0;

  /** `kind`, from 0 to 1, decides its colour, its side and its rhythm. */
  constructor(
    x: number,
    y: number,
    z: number,
    private readonly kind: number,
  ) {
    this.home = new Vector3(x, y, z);
    this.side = kind < 0.5 ? -1 : 1;
    const grey = kind < 0.7,
      feathers = grey ? '#8b95a3' : '#f2efe8',
      kit = new Kit();
    kit.ball(0, 0.12, 0, 0.085, feathers, { tall: 0.8 });
    kit.ball(0.07, 0.21, 0, 0.045, grey ? '#55707a' : feathers); // head
    kit.box(-0.11, 0.09, 0, 0.13, 0.02, 0.06, '#5c6673'); // tail
    kit.box(0.125, 0.2, 0, 0.035, 0.012, 0.012, '#e8a13c'); // beak
    kit.box(0, 0, 0.02, 0.008, 0.06, 0.008, '#d86a4a');
    kit.box(0, 0, -0.02, 0.008, 0.06, 0.008, '#d86a4a');
    this.wings = [wing(-1, grey), wing(1, grey)];
    this.body.add(new Mesh(kit.build(), plain), ...this.wings);
    this.body.position.copy(this.home);
    this.body.scale.set(this.side * 1.25, 1.25, 1.25);
  }

  update(dt: number, time: number, cat: { x: number; y: number } | null): void {
    const { home, body } = this,
      away = cat ? Math.abs(cat.x - home.x) : 99;
    if (this.flying <= 0 && cat && away < 1.15 && Math.abs(cat.y - home.y) < 2) this.flying = 0.001;
    if (this.flying <= 0) {
      this.fold(1.45);
      const pecking = Math.sin(time * 2.2 + this.kind * 20) > 0.6;
      body.rotation.z = pecking ? -0.5 + Math.sin(time * 14) * 0.12 : 0;
      return;
    }
    this.flying += dt;
    if (this.flying < FLIGHT) {
      // out in a loop, up and back
      const part = this.flying / FLIGHT,
        height = Math.sin(part * Math.PI);
      body.position.set(
        home.x + this.side * Math.sin(part * Math.PI * 2) * 2.6 * height,
        home.y + height * 3.6,
        home.z - height * 2.5,
      );
    } else if (away > 1.8) {
      this.flying = 0;
      body.position.copy(home);
    } else this.flying = FLIGHT - 0.4; // the cat is still there, so hover
    this.fold(Math.sin(time * 26 + this.kind * 9) * 0.95);
    body.rotation.z = 0.15;
  }
  private fold(angle: number): void {
    this.wings[0].rotation.x = angle;
    this.wings[1].rotation.x = -angle;
  }
}

function wing(side: 1 | -1, grey: boolean): Mesh {
  const shape = new BufferGeometry(),
    color = grey ? [0.32, 0.37, 0.44] : [0.85, 0.83, 0.78],
    corners = [0.06, 0, 0, -0.07, 0, 0, -0.1, 0, side * 0.2, 0.02, 0, side * 0.22],
    four = (values: number[]) => new Float32BufferAttribute([...values, ...values, ...values, ...values], 3);
  shape.setAttribute('position', new Float32BufferAttribute(corners, 3));
  shape.setAttribute('normal', four([0, 1, 0]));
  shape.setAttribute('color', four(color));
  shape.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
  const mesh = new Mesh(shape, plain);
  mesh.position.y = 0.15;
  return mesh;
}
