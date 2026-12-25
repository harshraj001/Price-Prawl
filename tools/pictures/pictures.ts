/** Draws the site's still pictures from the same 3D cat and city the pages use. Run with `npm run pictures`. */
import { plan, SAMPLE } from '../../src/web/lib/roofs';
import { Vector3 } from 'three';
import type { Answer } from '../../src/shared/types';
import type { Pose } from '../../src/web/scene/cat/Cat';
import type { Mood } from '../../src/web/scene/cat/moods';
import { CatStage, FRAMES, type Framing } from '../../src/web/scene/cat/CatStage';
import { COATS } from '../../src/web/scene/cat/coats';
import { City } from '../../src/web/scene/city/City';
import { catLight, SKIES } from '../../src/web/scene/city/moods';
import { logo } from './logo';

type Save = (name: string, data: string) => Promise<void>;
const save = (globalThis as unknown as { save: Save }).save;
const SIZE = 640;

function canvas(width: number, height: number): HTMLCanvasElement {
  const made = document.createElement('canvas');
  made.style.width = `${width}px`;
  made.style.height = `${height}px`;
  document.body.append(made);
  return made;
}

function smaller(from: HTMLCanvasElement, size: number): string {
  const view = document.createElement('canvas'),
    pen = view.getContext('2d')!;
  view.width = view.height = size;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(from, 0, 0, size, size);
  return view.toDataURL('image/webp', 0.88);
}

async function cats(): Promise<void> {
  const view = canvas(SIZE, SIZE),
    stage = new CatStage(view, { shells: 40, dpr: 1 });
  stage.cat.still = true; // no blinking halfway through a portrait
  stage.cat.target = new Vector3(0.1, 1.9, 6);
  const looks: [string, Pose, Mood, Framing?][] = [
    ['idle', 'sit', 'listen'],
    ['happy', 'sit', 'happy'],
    ['away', 'sit', 'away'],
    ['puzzled', 'sit', 'puzzled'],
    ['asleep', 'sleep', 'asleep'],
    ['walk', 'walk', 'idle'],
    ['face', 'sit', 'idle', { height: 1.86, ground: -0.6, x: 0, yaw: 0, eye: 2.1 }],
  ];
  for (const { id } of COATS) {
    stage.cat.dress(id);
    for (const [name, pose, mood, frame] of looks) {
      view.style.width = `${pose === 'sleep' ? Math.round(SIZE * 1.32) : SIZE}px`;
      stage.light(
        catLight(
          SKIES.light[mood === 'asleep' ? 'wait' : mood === 'away' ? 'else' : mood === 'puzzled' ? 'unsure' : 'buy'],
        ),
      );
      await stage.show(pose, mood);
      if (frame) stage.frame = frame;
      stage.resize();
      for (let i = 0; i < 40; i++) stage.cat.update(1 / 60);
      stage.draw(1 / 60);
      await save(`cats/${id}-${name}.webp`, name === 'face' ? smaller(view, 192) : view.toDataURL('image/webp', 0.86));
    }
    stage.frame = FRAMES.sit;
  }
  stage.dispose();
  view.remove();
}

async function icons(): Promise<void> {
  await save('favicon.svg', `data:image/svg+xml;base64,${btoa(logo({ small: true }))}`);
  for (const [name, size, look] of [
    ['192', 192, {}],
    ['512', 512, {}],
    ['mask', 512, { tile: 0, room: 9 }],
    ['apple', 180, { tile: 0, room: 4 }],
    ['32', 32, { small: true }],
    ['badge', 96, { plain: true }], // Android tints this one itself, so only its shape matters
  ] as const) {
    const view = document.createElement('canvas'),
      image = new Image();
    view.width = view.height = size;
    image.width = image.height = size;
    image.src = `data:image/svg+xml;base64,${btoa(logo(look))}`;
    await image.decode();
    view.getContext('2d')!.drawImage(image, 0, 0, size, size);
    await save(`icons/${name}.png`, view.toDataURL('image/png'));
  }
}

const NOW = SAMPLE.at(-1)![1];
const street = (days: number, seed: number, kites = 3) =>
  plan(SAMPLE, days, NOW, [{ name: '', from: NOW - 84, to: NOW - 66 }], { seed, kites }).city;

async function scenes(): Promise<void> {
  const view = canvas(960, 600),
    city = new City(view);
  for (const { id } of COATS) {
    city.paint(SKIES.light.buy);
    city.set(street(200, 4));
    await city.warm();
    city.resize();
    await city.addCat(id);
    city.enter(0.3);
    city.goTo(0.44);
    for (let i = 0; i < 95; i++) city.draw(1 / 60);
    await save(`art/pounce-${id}.webp`, view.toDataURL('image/webp', 0.84));
  }
  city.leave();
  view.style.width = '420px';
  view.style.height = '836px';
  for (const mode of ['light', 'dark'] as const) {
    city.paint(SKIES[mode].buy);
    city.set(street(90, 9, 2));
    city.resize();
    for (let i = 0; i < 90; i++) city.draw(1 / 60);
    await save(`art/wall-${mode}.webp`, view.toDataURL('image/webp', 0.84));
  }
  view.remove();
}

/** What a shared link shows. For a product it's the answer, in words as large as they get: a chat shows them at a quarter of the size. */
const CARDS: Record<'site' | Answer, [words: string, look: string, sky: Answer, high: number, seed: number]> = {
  site: ['Buy it now,<br>or wait?', 'happy', 'buy', 380, 7],
  buy: ['Buy it.', 'happy', 'buy', 300, 7],
  wait: ['Wait.', 'asleep', 'wait', 300, 4],
  else: ['Not<br>here.', 'away', 'else', 300, 9],
  unsure: ["Can't<br>say yet.", 'puzzled', 'unsure', 300, 5],
};
async function share(name: keyof typeof CARDS): Promise<void> {
  const [words, look, sky, high, seed] = CARDS[name],
    card = document.createElement('div');
  card.id = 'share';
  card.className = name;
  card.style.background = SKIES.light[sky].top;
  card.innerHTML = `<h1>${words}</h1><p>${logo()}PricePrawl</p><img src="/cats/calico-${look}.webp" alt="">`;
  document.getElementById('share')?.remove();
  document.body.append(card);
  const view = canvas(1200, high);
  card.append(view);
  const city = new City(view);
  city.paint(SKIES.light[sky]);
  city.set(street(330, seed));
  await city.warm();
  city.resize();
  for (let i = 0; i < 90; i++) city.draw(1 / 60);
  const image = new Image();
  image.src = view.toDataURL();
  image.className = 'street';
  await image.decode();
  view.replaceWith(image);
  await document.fonts.ready;
  await card.querySelector('img')!.decode();
}

const only = new URLSearchParams(location.search).get('only')?.split(',') ?? ['icons', 'scenes'];
for (const [name, make] of Object.entries({ cats, icons, scenes })) if (only.includes(name)) await make();
Object.assign(window, { share, done: true });
