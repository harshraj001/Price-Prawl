import { Mesh } from 'three';
import { type Dice, Kit, type Place, points } from './kit';
import type { Moving } from './moving';
import { plain } from './shaders';
import { seenAt } from './view';

const PAPER = '#fff3dc',
  STICK = '#6b4a34',
  SIZE = 0.62,
  WIDE = SIZE * 0.8;
type Corner = [x: number, y: number];
const TOP: Corner = [0, SIZE],
  LEFT: Corner = [-WIDE, 0.1],
  MIDDLE: Corner = [0, 0.1],
  RIGHT: Corner = [WIDE, 0.1],
  BOTTOM: Corner = [0, -SIZE * 1.15];

/** A paper kite on a string, the kind that fills the sky in January. */
export class Kite implements Moving {
  readonly body: Mesh;
  private readonly y: number;
  private readonly phase: number;

  constructor(
    color: string,
    private readonly x: number,
    height: number,
    random: Dice,
    private readonly across: number,
  ) {
    this.body = new Mesh(sew(color, random), plain);
    this.y = height + random() * 0.7;
    this.body.position.set(...seenAt(x, this.y, -4.5, across));
    this.phase = random() * 9;
  }

  update(_dt: number, time: number): void {
    const x = this.x + Math.sin(time * 0.42 + this.phase) * 0.7,
      y = this.y + Math.sin(time * 0.63 + this.phase * 2) * 0.3;
    this.body.position.set(...seenAt(x, y, -4.5, this.across));
    this.body.rotation.z = Math.sin(time * 0.8 + this.phase) * 0.22;
  }
}

function sew(color: string, random: Dice) {
  const kit = new Kit();
  kit.sheet([BOTTOM, RIGHT, MIDDLE], 0, 0, 0, color);
  kit.sheet([BOTTOM, MIDDLE, LEFT], 0, 0, 0, PAPER);
  kit.sheet([RIGHT, TOP, MIDDLE], 0, 0, 0, PAPER);
  kit.sheet([MIDDLE, TOP, LEFT], 0, 0, 0, color);
  kit.rod([...BOTTOM, 0.01], [...TOP, 0.01], 0.012, STICK);
  kit.rod([...LEFT, 0.01], [...RIGHT, 0.01], 0.012, STICK);

  // the tail, with bows
  let last: Place = [...BOTTOM, 0];
  for (let i = 1; i < 9; i++) {
    const next: Place = [Math.sin(i * 1.1) * 0.11, BOTTOM[1] - i * 0.17, 0];
    kit.rod(last, next, 0.008, PAPER);
    if (i % 2)
      for (const wing of [points('-0.09,0.05 0,0 -0.09,-0.05'), points('0.09,0.05 0.09,-0.05 0,0')])
        kit.sheet(wing, next[0], next[1], 0.01, color);
    last = next;
  }
  // the string, down to somebody on a roof we can't see
  last = [0, 0, 0];
  for (let i = 1; i <= 12; i++) {
    const t = i / 12,
      next: Place = [-2.6 * t + random() * 0.02, -6.5 * t - 1.1 * Math.sin(t * Math.PI), 0.6 * t];
    kit.rod(last, next, 0.0045, PAPER);
    last = next;
  }
  return kit.build();
}
