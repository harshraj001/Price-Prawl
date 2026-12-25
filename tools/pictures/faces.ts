import { Vector3 } from 'three';
import type { Cat } from '../../src/web/scene/cat/Cat';
import { CatStage, type Framing } from '../../src/web/scene/cat/CatStage';
import { COATS } from '../../src/web/scene/cat/coats';
import type { Light } from '../../src/web/scene/cat/light';

/** Drawn large and saved small, so that every hair is smooth. */
const LARGE = 960,
  SIZE = 192;
/** The disc behind the cat, in parts of the picture. There's room above it for the ears. */
const DISC = { x: 0.5, y: 0.545, r: 0.415 },
  RING = 0.028,
  CREAM = '#fffaf0';
const FRAME: Framing = { height: 1.92, ground: -0.405, x: 0, yaw: 0, eye: 1.9 };

/** Behind each coat, from the middle to the edge: colours that no part of that coat has, so its outline is always clear. */
const BEHIND: Record<string, [middle: string, edge: string]> = {
  calico: ['#a8efe0', '#3fb5a3'],
  ginger: ['#d3f3fb', '#69bfdc'],
  smoke: ['#ffe0d2', '#ff9c84'],
  midnight: ['#fff3c4', '#ffc13b'],
  tuxedo: ['#ffe3ea', '#ff9ab8'],
  siamese: ['#e4dcff', '#9d8aea'],
};
/** A lamp in front, and a bright edge all around. */
const STUDIO: Light = {
  key: '#fff3e2',
  keyDir: [-0.35, 0.6, 1],
  keyAmt: 2.05,
  sky: '#eef4ff',
  ground: '#c9b3a4',
  rim: '#fff4dc',
  rimAmt: 1.5,
};

/** A portrait of each coat, for the header and the coat picker, and one that winks. */
export async function faces(save: (name: string, data: string) => Promise<void>): Promise<void> {
  const view = document.createElement('canvas');
  view.style.width = view.style.height = `${LARGE}px`;
  document.body.append(view);
  const stage = new CatStage(view, { shells: 40, dpr: 1 }),
    { cat } = stage;
  cat.still = true;
  await stage.show('sit', 'idle');
  stage.frame = FRAME;
  stage.resize();
  stage.light(STUDIO);
  cat.target = new Vector3(0, 1.95, 9);
  cat['collar'].bell.position.y += 0.09; // up under the chin, where the picture still shows it
  for (const { id } of COATS) {
    cat.dress(id);
    for (const look of ['face', 'wink'] as const) {
      cat.update(1 / 60);
      pull(cat, look === 'wink');
      stage.renderer.render(stage.scene, stage.camera);
      await save(`cats/${id}-${look}.webp`, portrait(view, BEHIND[id]!));
    }
  }
  stage.dispose();
  view.remove();
}

/** A face for a very small picture: eyes wide open, or one of them shut with the head tilted. */
function pull(cat: Cat, wink: boolean): void {
  const [left, right] = cat['face'].eyes,
    ahead = (side: number) => new Vector3(side * -0.05, 0.02, 1);
  left.set(wink ? 0 : 1.04, wink ? 1 : 0, 0.62, ahead(-1));
  right.set(1.04, 0, 0.62, ahead(1));
  if (wink) cat['bones']['head']!.rotateZ(0.1);
}

function portrait(cat: HTMLCanvasElement, [middle, edge]: [string, string]): string {
  const x = DISC.x * LARGE,
    y = DISC.y * LARGE,
    r = DISC.r * LARGE,
    ring = RING * LARGE,
    disc = (pen: CanvasRenderingContext2D, radius: number) => {
      pen.beginPath();
      pen.arc(x, y, radius, 0, Math.PI * 2);
    };
  // The cat stays inside the ring, except for its ears
  const [framed, cut] = sheet(LARGE);
  disc(cut, r);
  cut.rect(0, 0, LARGE, y);
  cut.clip();
  cut.drawImage(cat, 0, 0, LARGE, LARGE);
  // The ring runs around the ears too, so dark ones show on a dark page
  const [rim, brush] = sheet(LARGE);
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    brush.drawImage(framed, Math.cos(angle) * ring, Math.sin(angle) * ring);
  }
  disc(brush, r + ring);
  brush.fill();
  brush.globalCompositeOperation = 'source-in';
  brush.fillStyle = CREAM;
  brush.fillRect(0, 0, LARGE, LARGE);

  const [whole, pen] = sheet(LARGE);
  pen.shadowColor = '#0008'; // for pages as light as the ring
  pen.shadowBlur = LARGE * 0.016;
  pen.drawImage(rim, 0, 0);
  pen.shadowColor = 'transparent';
  const colour = pen.createRadialGradient(x, y - r * 0.2, r * 0.3, x, y, r);
  colour.addColorStop(0, middle);
  colour.addColorStop(1, edge);
  pen.fillStyle = colour;
  disc(pen, r);
  pen.fill();
  pen.drawImage(framed, 0, 0);

  const [small, fine] = sheet(SIZE);
  fine.imageSmoothingQuality = 'high';
  fine.drawImage(whole, 0, 0, SIZE, SIZE);
  return small.toDataURL('image/webp', 0.8);
}
function sheet(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const made = document.createElement('canvas');
  made.width = made.height = size;
  return [made, made.getContext('2d')!];
}
