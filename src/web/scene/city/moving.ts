import type { Object3D } from 'three';

/** Something in the street that moves by itself. */
export interface Moving {
  readonly body: Object3D;
  /** `cat` is null while there is no cat on the roofs. Times are in seconds, places in units. */
  update(dt: number, time: number, cat: { x: number; y: number } | null): void;
}
