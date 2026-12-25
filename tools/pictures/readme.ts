/** Builds the README's pictures from the real cat, street, logos and screens. Run with `npm run readme`. */
import { renderToStaticMarkup } from 'react-dom/server';
import { Vector3 } from 'three';
import { levelOf, SHOPS } from '../../src/shared/shops';
import { plan, SAMPLE } from '../../src/web/lib/roofs';
import { CatStage } from '../../src/web/scene/cat/CatStage';
import { COATS } from '../../src/web/scene/cat/coats';
import { City } from '../../src/web/scene/city/City';
import { catLight, SKIES } from '../../src/web/scene/city/moods';
import { VIEW } from '../../src/web/scene/city/view';
import { Paw } from '../../src/web/ui/icons';
import { logo } from './logo';

type Shots = Record<string, string>;
const NOW = SAMPLE.at(-1)![1];

function add(id: string, html: string, className = 'board'): HTMLElement {
  const made = document.createElement('section');
  made.id = id;
  made.className = className;
  made.innerHTML = html;
  document.body.append(made);
  return made;
}
function canvas(into: HTMLElement, width: number, height: number, className = ''): HTMLCanvasElement {
  const made = document.createElement('canvas');
  made.className = className;
  made.style.width = `${width}px`;
  made.style.height = `${height}px`;
  into.append(made);
  return made;
}
/** Swaps a canvas for a picture of it, so nothing moves or gets lost while the page is photographed. */
async function freeze(view: HTMLCanvasElement): Promise<void> {
  const image = new Image();
  image.src = view.toDataURL();
  image.className = view.className;
  image.style.cssText = `${view.style.cssText};position:absolute`;
  await image.decode();
  view.replaceWith(image);
}
const wires = (paths: string) =>
  `<svg class="wires" width="1600" height="800" fill="none" stroke="#ffcf66" stroke-width="4" stroke-linecap="round"><defs><marker id="tip" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M2 2l7 4-7 4" fill="none" stroke="#ffcf66" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>${paths}</svg>`;

// The hero stands on this street. The cat is filmed apart from it, see film()
async function hero(): Promise<void> {
  const board = add('hero', `<p class="name">${logo()}PricePrawl</p><h1 class="big">Buy it now,<br>or wait?</h1>`),
    view = canvas(board, 1600, 340, 'city'),
    city = new City(view);
  city.paint(SKIES.light.buy);
  city.set(
    plan(SAMPLE, 330, NOW, [{ name: '', from: NOW - 84, to: NOW - 66 }], {
      seed: 7,
      kites: 3,
      across: (VIEW.high * 1600) / 340,
    }).city,
  );
  await city.warm();
  city.resize();
  for (let i = 0; i < 90; i++) city.draw(1 / 60);
  await freeze(view);
}
/** One wave of the paw as see-through pictures. The last ones melt into the moment before the first, so it runs in a circle. */
async function film(size: number, count: number, rate: number): Promise<string[]> {
  const MELT = 9;
  const view = canvas(document.body, size, size),
    stage = new CatStage(view, { shells: 40, dpr: 1 }),
    { cat } = stage;
  cat.target = new Vector3(-0.5, 1.75, 6);
  stage.light(catLight(SKIES.light.buy));
  await stage.show('sit', 'listen');
  Math.random = () => 0.62; // the same blinks and glances every time
  const step = () => {
    for (let i = 0; i < 60 / rate; i++) cat.update(1 / 60);
    stage.draw(0);
  };
  for (let i = 0; i < 75; i++) step(); // until its eyes are wide open
  const frames: HTMLCanvasElement[] = [];
  const keep = () => {
    const copy = document.createElement('canvas');
    copy.width = copy.height = size;
    copy.getContext('2d')!.drawImage(view, 0, 0);
    frames.push(copy);
  };
  for (let i = 0; i < MELT + count; i++) {
    if (i === MELT + 5) cat.hello();
    step();
    keep();
  }
  const before = frames.splice(0, MELT);
  before.forEach((early, i) => {
    const late = frames[count - MELT + i]!,
      pen = late.getContext('2d')!,
      part = (i + 1) / (MELT + 1);
    pen.globalCompositeOperation = 'destination-out';
    pen.globalAlpha = part;
    pen.fillRect(0, 0, size, size);
    pen.globalCompositeOperation = 'lighter';
    pen.drawImage(early, 0, 0);
  });
  view.remove();
  return frames.map((frame) => frame.toDataURL('image/png'));
}

const phone = (shot: string) => `<img class="phone" src="${shot}" alt="">`;
const answers = ({ buy, wait, other }: Shots) =>
  add('answers', [buy, wait, other].map((shot) => `<div>${phone(shot!)}</div>`).join(''));
const phones = ({ ask, list, deals, game }: Shots) =>
  add('phones', [ask, list, deals, game].map((shot) => phone(shot!)).join(''));

async function street(): Promise<void> {
  const HIGH = 820,
    board = add('street', ''),
    view = canvas(board, 1600, 610, 'city'),
    city = new City(view),
    // Two stretches nobody saw, and a sale. The prices are made up to show everything a street can have
    history = SAMPLE.filter((_, i) => i !== 13 && i !== 14),
    made = plan(history, 300, NOW, [{ name: '', from: NOW - 214, to: NOW - 194 }], {
      seed: 5,
      kites: 2,
      across: (VIEW.high * 1600) / 610,
    });
  city.paint(SKIES.light.buy);
  city.set(made.city);
  await city.warm();
  city.resize();
  await city.addCat('calico');
  city.enter(0.4);
  city.goTo(0.5);
  for (let i = 0; i < 170; i++) city.draw(1 / 60);

  const gap = made.city.roofs.find((roof) => roof.gap)!,
    top = (x: number) => city.toPixels(x, city.roofAt(x * city.across))[1];
  const notes: [at: number, y: number, title: string, text: string][] = [
    [0.158, top(0.158), 'Taller is dearer', 'The higher the roof, the higher the price'],
    [0.326, top(0.326) - 72, 'Lights mean a sale', 'So you can see if it really was one'],
    [city.catX + 0.012, city.catTop + 4, 'Drag the cat', 'It reads you the price of any day'],
    [made.low!.at, top(made.low!.at) - 62, 'Follow the fish', 'It hangs at the lowest price'],
    [(gap.a + gap.b) / 2, top((gap.a + gap.b) / 2) - 26, 'Half-built', 'Nobody saw a price, so none is made up'],
  ];
  notes.forEach(([at, y, title, text], i) => {
    const left = 28 + i * 312,
      x = Math.min(left + 270, Math.max(left + 26, at * 1600));
    board.insertAdjacentHTML(
      'beforeend',
      `<i class="line" style="left:${x}px;top:120px;height:${HIGH - 610 + y - 120}px"></i><p class="note" style="left:${left}px"><b>${title}</b>${text}</p>`,
    );
  });
  await freeze(view);
}

/** Swiss Military has two shops with one logo. Side by side they look like a mistake. */
const TWIN = SHOPS.filter((shop) => shop.name.startsWith('Swiss Military'))[1]?.id;
function shops(): void {
  const known = SHOPS.filter((shop) => levelOf(shop) !== 'new' && shop.id !== TWIN),
    colors = ['#c4155a', '#00897b', '#ff9d1c', '#3f6fd8'],
    wide = 1600 / 20;
  const stripes = Array.from({ length: 20 }, (_, i) => {
    const color = colors[Math.floor(i / 5)]!,
      d = `M${i * wide} 0h${wide}v88a${wide / 2} ${wide / 2} 0 0 1-${wide} 0z`;
    return `<path d="${d}" fill="${(i % 5) % 2 ? '#fff' : color}"/>${(i % 5) % 2 ? `<path d="${d}" fill="${color}" opacity=".22"/>` : ''}`;
  }).join('');
  const rows: string[] = [],
    all = [...known];
  while (all.length)
    rows.push(
      all
        .splice(0, all.length > 17 ? 17 : all.length)
        .map((shop) => `<li><img src="/logos/${shop.id}.webp" alt=""></li>`)
        .join(''),
    );
  add(
    'shops',
    `<svg class="roof" viewBox="0 0 1600 128">${stripes}<path d="M0 0h1600v20H0z" fill="#0003"/><path d="M0 70h1600v18H0z" fill="#0001"/></svg>${rows.map((row) => `<ul>${row}</ul>`).join('')}`,
  );
}
function cats(): void {
  const looks = ['idle', 'happy', 'away', 'puzzled', 'idle', 'happy'],
    sky = ['#00695f', '#7a3db8', '#c4155a', '#1f4f86', '#ff9d1c', '#00897b'];
  add(
    'cats',
    COATS.map(
      ({ id, label }, i) =>
        `<div style="background:${sky[i]};color:${i === 4 ? '#231800' : '#fff'}"><img src="/cats/${id}-${looks[i]}.webp" alt=""><b>${label}</b></div>`,
    ).join(''),
    '',
  );
}
function how(): void {
  const row = (ids: string[]) =>
    `<div class="row">${ids.map((id) => `<img src="/logos/${id}.webp" alt="">`).join('')}</div>`;
  add(
    'how',
    `${wires(`<path d="M452 318H574" marker-start="url(#tip)" marker-end="url(#tip)"/><path d="M574 438H452" marker-end="url(#tip)"/><path d="M1026 210H1120" marker-end="url(#tip)"/><path d="M1026 436H1120" marker-end="url(#tip)"/><path d="M800 528V584" marker-start="url(#tip)" marker-end="url(#tip)"/>`)}
    <img class="cat" src="/cats/calico-idle.webp" alt="" style="width:236px;left:132px;top:36px">
    <span class="label" style="left:452px;top:270px">/api</span><span class="label" style="left:452px;top:390px">web push</span>
    <div class="box" style="left:60px;top:246px;width:380px;height:272px"><h2>Your browser</h2><p>React draws the pages, three.js the cat and the street. It opens without a connection.</p></div>
    <div class="box worker" style="left:586px;top:84px;width:428px;height:434px"><h2>One Cloudflare Worker</h2><p>Finds the product in whatever was pasted, reads its price, and decides: buy, wait or elsewhere.</p><p style="margin-top:20px">Every five minutes it looks at the prices people watch, and tells them once when one drops.</p></div>
    <div class="box" style="left:1132px;top:84px;width:408px;height:238px"><h2>The shops’ own pages</h2><p>Today’s price</p>${row(['boat', 'nykaa', 'decathlon', 'croma', 'puma'])}</div>
    <div class="box" style="left:1132px;top:350px;width:408px;height:168px"><h2>A public price site</h2><p>What it cost before, day by day, for 16 shops</p></div>
    <div class="box" style="left:586px;top:596px;width:428px;height:120px;padding-top:20px"><h2>D1 database</h2><p style="margin-top:4px">Products, lists, sessions</p></div>`,
  );
}
function small(): void {
  add('try', `${renderToStaticMarkup(Paw())}Ask Prawl about a price`, '');
  add('wordmark-light', `${logo()}PricePrawl`, 'wordmark');
  add('wordmark-dark', `${logo()}PricePrawl`, 'wordmark');
}

Object.assign(window, {
  film,
  logo,
  async build(shots: Shots) {
    await hero();
    answers(shots);
    await street();
    shops();
    phones(shots);
    cats();
    how();
    small();
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode()));
  },
});
