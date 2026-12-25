import { type BufferGeometry, Mesh } from 'three';
import { type Dice, Kit, points } from './kit';
import type { Moving } from './moving';
import { plainGlow } from './shaders';

/** A vehicle that crosses the view, waits a while out of sight and comes round again. */
class Vehicle implements Moving {
  readonly body: Mesh;
  private wait = 0;

  /** A negative speed goes to the left. */
  constructor(
    shape: BufferGeometry,
    private readonly speed: number,
    private readonly across: number,
    x: number,
    z: number,
  ) {
    this.body = new Mesh(shape, plainGlow);
    this.body.position.set(x, -0.08, z);
    this.body.scale.x = Math.sign(speed);
  }
  update(dt: number, time: number): void {
    const { position } = this.body;
    position.x += this.speed * dt;
    if (this.speed > 0 ? position.x > this.across + 3 : position.x < -3) {
      this.wait -= dt;
      if (this.wait < 0) {
        position.x = this.speed > 0 ? -2.5 : this.across + 2.5;
        this.wait = 1 + Math.random() * 5;
      }
    }
    position.y = -0.08 + Math.abs(Math.sin(time * 11 + this.speed)) * 0.008; // the engine shakes it
  }
}

/** Two autos and a bus. */
export function traffic(across: number, random: Dice): Vehicle[] {
  return [0, 1, 2].map((i) => {
    const isBus = i === 1,
      shape = isBus ? bus() : auto(i === 0 ? '#ffffff' : '#f4c430'),
      speed = (isBus ? 1.5 : 2.1 + random()) * (i % 2 ? -1 : 1);
    return new Vehicle(shape, speed, across, random() * across, i % 2 ? 1.3 : 2.05);
  });
}

const GREEN = '#1f8a5b',
  YELLOW = '#f4c430',
  TYRE = '#1d1f22',
  HUB = '#b9c0c2',
  HEADLIGHT = '#fff2c0',
  BRAKE = '#ff3b30';

function auto(stripe: string): BufferGeometry {
  const kit = new Kit(),
    floor = 0.16;
  kit.box(0, floor, 0, 1.18, 0.34, 0.6, GREEN);
  kit.box(0.52, floor, 0, 0.3, 0.42, 0.5, GREEN, { tilt: 0 });
  kit.box(-0.06, floor + 0.72, 0, 1.12, 0.09, 0.64, YELLOW);
  kit.box(-0.56, floor + 0.3, 0, 0.09, 0.46, 0.6, YELLOW);
  kit.box(0.46, floor + 0.42, 0, 0.03, 0.34, 0.56, '#cfe7ea'); // windscreen
  for (const z of [-0.29, 0.29]) {
    kit.rod([0.46, floor + 0.38, z], [0.42, floor + 0.74, z], 0.018, '#2b2b2b');
    kit.rod([-0.12, floor + 0.32, z], [-0.12, floor + 0.74, z], 0.016, '#2b2b2b');
  }
  kit.box(-0.3, floor + 0.32, 0, 0.36, 0.16, 0.5, '#7a2f3a'); // the seat
  kit.ball(0.16, floor + 0.56, 0.05, 0.1, '#8a5a3c'); // the driver
  kit.box(0.14, floor + 0.3, 0.05, 0.18, 0.18, 0.24, '#8f9a5a');
  for (const [x, z] of points('-0.36,0.3 -0.36,-0.3 0.54,0'))
    wheel(kit, x, z, {
      radius: 0.09,
      blocks: 10,
      middle: 0.13,
      block: [0.07, 0.06, 0.07],
      hub: [0.08, 0.08],
      low: 0.09,
    });
  kit.ball(0.7, floor + 0.28, 0, 0.055, HEADLIGHT, { extra: 2.4 });
  kit.box(-0.61, floor + 0.1, 0.2, 0.02, 0.07, 0.08, BRAKE, { extra: 1.4 });
  kit.box(0.0, floor + 0.14, 0.302, 0.5, 0.05, 0.004, stripe);
  return kit.build();
}

function bus(): BufferGeometry {
  const kit = new Kit();
  kit.box(0, 0.2, 0, 2.7, 1.08, 0.72, '#d32f2f');
  kit.box(0, 0.2, 0, 2.74, 0.14, 0.75, '#fff4e0');
  kit.box(0, 1.28, 0, 2.6, 0.07, 0.66, '#f5e9d6');
  for (let i = 0; i < 7; i++) {
    const lit = i % 3 !== 0;
    kit.box(-1.08 + i * 0.35, 0.74, 0.365, 0.28, 0.34, 0.01, lit ? '#ffe3a6' : '#9fc6cf', { extra: lit ? 0.55 : 0.05 });
  }
  kit.box(1.36, 0.66, 0, 0.02, 0.5, 0.62, '#bfe0e6'); // windscreen
  kit.box(1.2, 0.22, 0.367, 0.24, 0.84, 0.01, '#7c1f22'); // door
  for (const x of [-0.85, 0.85])
    for (const z of [-0.3, 0.3])
      wheel(kit, x, z, {
        radius: 0.13,
        blocks: 12,
        middle: 0.17,
        block: [0.08, 0.07, 0.1],
        hub: [0.11, 0.1],
        low: 0.12,
      });
  for (const z of [-0.24, 0.24]) kit.ball(1.38, 0.36, z, 0.055, HEADLIGHT, { extra: 2.4 });
  kit.box(-1.36, 0.3, 0.24, 0.02, 0.08, 0.1, BRAKE, { extra: 1.4 });
  kit.box(0.1, 1.12, 0.366, 1.7, 0.09, 0.01, '#ffd23f', { extra: 0.4 }); // where it's going
  return kit.build();
}

interface Wheel {
  radius: number;
  /** The tyre is a ring of small blocks. */
  blocks: number;
  block: [width: number, height: number, depth: number];
  middle: number;
  hub: [width: number, height: number];
  low: number;
}
function wheel(kit: Kit, x: number, z: number, { radius, blocks, block, middle, hub, low }: Wheel): void {
  const [w, h, d] = block;
  for (let i = 0; i < blocks; i++) {
    const angle = (i / blocks) * Math.PI * 2;
    kit.box(x + Math.cos(angle) * radius, middle + Math.sin(angle) * radius - h / 2, z, w, h, d, TYRE);
  }
  kit.box(x, low, z, hub[0], hub[1], hub[0], HUB);
}
