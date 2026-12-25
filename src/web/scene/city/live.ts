import type { CityData } from './City';
import type { Sky } from './moods';

/** What a page can do with the rooftops, whether they are drawn in 3D or flat. */
export interface Rooftops {
  readonly canvas: HTMLCanvasElement;
  still: boolean;
  showFish: boolean;
  onStep: ((x: number) => void) | null;
  readonly catX: number;
  readonly catTop: number;
  readonly running: boolean;
  /** Width of the canvas in CSS pixels, remembered so that nobody has to ask the browser on every step. */
  readonly wide: number;
  addCat(coat: string): Promise<unknown>;
  paint(sky: Sky): void;
  set(data: CityData, animate?: boolean): void;
  resize(): void;
  roofAt(x: number): number;
  toPixels(x: number, y: number): [number, number];
  enter(x: number): void;
  leave(): void;
  goTo(x: number): void;
  /** Puts the cat at the start of a run, ready to go, as soon as the houses stand. */
  getReady(): void;
  dash(ms: number, end: () => void): void;
  /** Ends the run with a jump. */
  pounce(): void;
  /** Shows the rest of a street that had `mist`. */
  liftMist(): void;
  draw(dt: number): void;
  start(): void;
  stop(): void;
}
let loading: Promise<Rooftops> | null = null;

/** One city for the whole site, like the cat. Pages borrow it and give it back. */
export function loadCity(): Promise<Rooftops> {
  loading ??= make().catch((error: unknown) => {
    loading = null; // so the next page can try again
    throw error;
  });
  return loading;
}
async function make(): Promise<Rooftops> {
  const canvas = () => {
    const element = document.createElement('canvas');
    element.setAttribute('aria-hidden', 'true');
    return element;
  };
  // Nearly everyone needs it, so it's on its way while we find out
  const city = import('./City');
  city.catch(() => {});
  const { canDraw } = await import('../cat/CatStage');
  if (canDraw())
    try {
      const { City } = await city;
      return new City(canvas());
    } catch {
      /* draw it flat instead */
    }
  const { FlatCity } = await import('./FlatCity');
  return new FlatCity(canvas()); // a new canvas, because the first may belong to WebGL now
}
