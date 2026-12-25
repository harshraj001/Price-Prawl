import type { Pose } from './Cat';
import type { CatStage } from './CatStage';
import type { Light } from './light';
import type { Mood } from './moods';
import { breathe } from '../prepare';

/**
 * There is one live cat for the whole site. It sits wherever a page or dialog last asked for it,
 * and goes back to the previous spot when that one closes. One cat means one WebGL canvas,
 * which is quick to move and never runs out.
 */
/** What a spot shows: a picture until the cat is ready, the cat itself, or nothing while the cat sits in a dialog. */
export type Presence = 'picture' | 'here' | 'away';
export interface Spot {
  el: HTMLElement;
  pose: Pose;
  mood: Mood;
  light: Light | null;
  show: (state: Presence) => void;
}
const spots: Spot[] = [];
let stage: CatStage | null = null,
  loading: Promise<CatStage | null> | null = null,
  current: Spot | null = null,
  seen = false,
  calm = false,
  coat = 'calico',
  turn = 0,
  greeted = false,
  posing: Promise<void> = Promise.resolve();

const watcher =
  typeof IntersectionObserver === 'undefined'
    ? null
    : new IntersectionObserver(
        ([entry]) => {
          seen = !!entry?.isIntersecting;
          run();
        },
        { rootMargin: '60px' },
      );
const sizer =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(() => {
        if (stage && current) {
          stage.resize();
          if (!stage.running) stage.draw(0);
        }
      });
function run(): void {
  if (stage && current && seen && !calm && !document.hidden) stage.start();
  else stage?.stop();
}
document.addEventListener('visibilitychange', run);

function load(): Promise<CatStage | null> {
  loading ??= import('./CatStage')
    .then(async ({ CatStage: Stage, canDraw, growStrands, loadModel }) => {
      if (!canDraw()) return null;
      if (current) loadModel(current.pose).catch(() => {}); // on its way while the fur is made
      await breathe();
      await growStrands();
      await breathe();
      const canvas = document.createElement('canvas');
      canvas.className = 'live';
      canvas.setAttribute('aria-hidden', 'true');
      stage = new Stage(canvas);
      stage.cat.still = calm;
      stage.cat.dress(coat);
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        stage?.stop();
        current?.show('picture');
      });
      canvas.addEventListener('webglcontextrestored', () => {
        if (current) void sit(current);
      });
      return stage;
    })
    .catch(() => null);
  return loading;
}
async function sit(spot: Spot): Promise<void> {
  const mine = ++turn,
    cat = await load();
  if (!cat || mine !== turn || spot !== current) return;
  if (cat.canvas.parentElement !== spot.el) {
    watcher?.disconnect();
    sizer?.disconnect();
    spot.el.append(cat.canvas);
    watcher?.observe(spot.el);
    sizer?.observe(spot.el);
  }
  if (spot.light) cat.light(spot.light);
  // Poses load one after another, or a slow old one could land on top of the new one
  posing = posing.then(() => (mine === turn ? cat.show(spot.pose, spot.mood) : undefined)).catch(() => {});
  await posing;
  if (mine !== turn || spot !== current) return;
  spot.show('here');
  run();
  if (greeted) return;
  greeted = true; // once per visit is friendly, more would be a distraction
  setTimeout(() => cat.cat.hello(), 900);
}
function settle(): void {
  const top = spots.at(-1) ?? null;
  if (top === current) return;
  if (current) current.show(spots.includes(current) ? 'away' : 'picture');
  current = top;
  if (top) {
    top.show('picture');
    void sit(top);
  } else {
    turn++;
    stage?.stop();
    stage?.canvas.remove();
  }
}
export function claim(spot: Spot): () => void {
  spots.push(spot);
  settle();
  return () => {
    spots.splice(spots.indexOf(spot), 1);
    settle();
  };
}
export function adjust(spot: Spot, next: Partial<Pick<Spot, 'pose' | 'mood' | 'light'>>): void {
  Object.assign(spot, next);
  if (spot === current) void sit(spot);
}
export function setCalm(on: boolean): void {
  calm = on;
  if (stage) {
    stage.cat.still = on;
    if (!stage.running) stage.draw(0);
  }
  run();
}
export function setCoat(id: string): void {
  coat = id;
  stage?.cat.dress(id);
  if (stage && !stage.running && current) stage.draw(0);
}
/** The stage, but only for the spot the cat is really sitting in. */
export const catAt = (spot: Spot | null): CatStage | null => (spot && spot === current ? stage : null);
export const catNow = (): CatStage | null => (current ? stage : null);
