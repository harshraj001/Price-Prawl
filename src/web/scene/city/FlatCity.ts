import { picture } from '../../lib/pictures';
import type { CityData } from './City';
import type { Rooftops } from './live';
import type { Sky } from './moods';
import { FISH_UP, mistFrom, RUN, VIEW } from './view';

const WALLS = ['#d9724a', '#3f8f86', '#e2a63d', '#5f9a72', '#d77a7f', '#4f7d99', '#cfae86'];
/** The same rooftops without 3D, for devices that can't draw them smoothly. */
export class FlatCity implements Rooftops {
  still = false;
  showFish = true;
  wide = 600;
  private high = 340;
  onStep: ((x: number) => void) | null = null;
  private readonly pen: CanvasRenderingContext2D;
  private data: CityData | null = null;
  private sky: Sky | null = null;
  private x = 0;
  private goal = 0;
  private y = 3;
  private face = 1;
  private here = false;
  private raf = 0;
  private last = 0;
  private time = 0;
  private grown = 1;
  /** How much of the mist is gone, from 0 to 1. */
  private gone = 1;
  private lifting = false;
  private cat: HTMLImageElement | null = null;
  private run: { ms: number; t: number; from: number; to: number; end: () => void } | null = null;
  constructor(readonly canvas: HTMLCanvasElement) {
    this.pen = canvas.getContext('2d')!;
    canvas.style.color = 'var(--road)'; // the page goes on below in the same colour
  }
  get catX(): number {
    return this.x;
  }
  get catTop(): number {
    return this.toPixels(this.x, this.y + 2.2)[1];
  }
  get running(): boolean {
    return this.raf !== 0;
  }
  async addCat(coat: string): Promise<void> {
    const image = new Image();
    image.src = picture(`/cats/${coat}-walk.webp`);
    await image.decode().catch(() => {});
    this.cat = image;
    this.draw(0);
  }
  paint(sky: Sky): void {
    this.sky = sky;
    this.draw(0);
  }
  set(data: CityData, animate = false): void {
    if (!data.mist) this.gone = 1;
    else if (data !== this.data) {
      this.gone = 0;
      this.lifting = false;
    }
    this.data = data;
    this.grown = animate && !this.still ? 0 : 1;
    this.y = this.roofAt(this.x);
    this.resize();
  }
  resize(): void {
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.wide = this.canvas.clientWidth || 600;
    this.high = this.canvas.clientHeight || 340;
    this.canvas.width = this.wide * ratio;
    this.canvas.height = this.high * ratio;
    this.draw(0);
    if (this.here) this.onStep?.(this.x);
  }
  roofAt(x: number): number {
    return this.data?.roofs.find((roof) => x >= roof.a && x <= roof.b)?.y ?? 3;
  }
  toPixels(x: number, y: number): [number, number] {
    return [x * this.wide, (1 - (y - VIEW.floor) / VIEW.high) * this.high];
  }
  enter(x: number): void {
    this.x = this.goal = x;
    this.y = this.roofAt(x);
    this.here = true;
    this.draw(0);
  }
  leave(): void {
    this.here = false;
    this.run = null;
    this.draw(0);
  }
  goTo(x: number): void {
    this.goal = Math.max(0.004, Math.min(0.996, x));
    if (this.still || !this.running) {
      this.x = this.goal;
      this.y = this.roofAt(this.x);
      this.draw(0);
      this.onStep?.(this.x);
    }
  }
  getReady(): void {
    this.face = 1;
    this.enter(RUN.from);
  }
  dash(ms: number, end: () => void): void {
    this.enter(RUN.from);
    this.run = { ms, t: 0, ...RUN, end };
  }
  pounce(): void {
    this.run = null;
    this.goal = this.x;
  }
  liftMist(): void {
    this.lifting = true;
  }
  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.draw(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  private move(dt: number): void {
    this.time += dt;
    this.grown = Math.min(1, this.grown + dt / 0.9);
    if (this.lifting) this.gone = this.still ? 1 : Math.min(1, this.gone + dt / 0.9);
    const before = this.x;
    if (this.run) {
      const run = this.run;
      run.t += dt * 1000;
      const part = Math.min(1, run.t / run.ms);
      this.x = this.goal = run.from + (run.to - run.from) * part;
      if (part >= 1) {
        this.run = null;
        run.end();
      }
    } else this.x += (this.goal - this.x) * (1 - Math.exp(-10 * dt));
    if (Math.abs(this.x - before) > 1e-5) {
      this.face = this.x < before ? -1 : 1;
      this.onStep?.(this.x);
    }
    this.y += (this.roofAt(this.x) - this.y) * (1 - Math.exp(-16 * dt));
  }
  draw(dt: number): void {
    const { data, sky, pen } = this;
    if (!data || !sky) return;
    this.move(dt);
    const w = this.canvas.width,
      h = this.canvas.height,
      unit = h / VIEW.high,
      up = (y: number) => h - (y - VIEW.floor) * unit,
      grow = 1 - (1 - this.grown) ** 3;
    const air = pen.createLinearGradient(0, 0, 0, h);
    air.addColorStop(0, sky.top);
    air.addColorStop(0.75, sky.low);
    pen.fillStyle = air;
    pen.fillRect(0, 0, w, h);
    data.roofs.forEach((roof, i) => {
      const x = roof.a * w,
        wide = Math.max(2, roof.b * w - x),
        top = up(roof.y * grow);
      pen.fillStyle = roof.gap ? '#c9cfca' : WALLS[(i * 3 + data.seed) % WALLS.length]!;
      pen.fillRect(x, top, wide + 1, h - top);
      if (sky.night) {
        pen.fillStyle = '#0a1a3066';
        pen.fillRect(x, top, wide + 1, h - top);
      }
      pen.fillStyle = '#ffffff40';
      pen.fillRect(x - 2, top, wide + 4, Math.max(3, unit * 0.12));
      const size = unit * 0.26,
        step = unit * 0.62,
        columns = Math.floor((wide - size) / step);
      for (let c = 0; c < columns; c++)
        for (let r = 0; top + unit * 0.5 + r * step * 1.15 < h - unit * 1.6; r++) {
          pen.fillStyle = (i * 7 + c * 3 + r * 5) % 4 ? '#21333a99' : '#ffe08a';
          pen.fillRect(
            x + (wide - columns * step) / 2 + c * step + (step - size) / 2,
            top + unit * 0.5 + r * step * 1.15,
            size,
            size * 1.35,
          );
        }
    });
    pen.fillStyle = getComputedStyle(this.canvas).color;
    pen.fillRect(0, up(-0.1), w, h);
    const low = data.roofs.find((roof) => roof.low);
    if (low && this.showFish) {
      const x = ((low.a + low.b) / 2) * w,
        y = up(low.y * grow + FISH_UP + Math.sin(this.time * 2) * 0.06),
        s = unit * 0.42;
      pen.fillStyle = '#e8432b';
      pen.beginPath();
      pen.ellipse(x, y, s, s * 0.52, 0, 0, 7);
      pen.moveTo(x + s * 0.8, y);
      pen.lineTo(x + s * 1.6, y - s * 0.5);
      pen.lineTo(x + s * 1.6, y + s * 0.5);
      pen.closePath();
      // A pale edge, because one of the skies is as orange as the fish
      pen.strokeStyle = '#fff7e6';
      pen.lineWidth = Math.max(2, unit * 0.12);
      pen.lineJoin = 'round';
      pen.stroke();
      pen.fill();
    }
    if (this.here && this.cat?.complete && this.cat.naturalWidth) {
      const s = unit * 2.7,
        bob = this.still ? 0 : Math.abs(Math.sin(this.x * 90)) * unit * 0.1;
      pen.save();
      pen.translate(this.x * w, up(this.y) - bob);
      pen.scale(this.face, 1);
      pen.drawImage(this.cat, -s / 2, -s * 0.91, s, s);
      pen.restore();
    }
    if (this.gone < 1) this.drawMist(sky, w, h);
  }
  /** Puffs of low cloud over everything ahead of the cat. */
  private drawMist(sky: Sky, w: number, h: number): void {
    const { pen } = this,
      from = mistFrom(this.here ? this.x : RUN.from, w / h) * h + (w + h * 0.2) * this.gone ** 1.6,
      size = h * 0.09,
      fade = (color: string, strength: string) => {
        const across = pen.createLinearGradient(from, 0, from + h * 0.2, 0);
        across.addColorStop(0, `${color}00`);
        across.addColorStop(1, color + strength);
        return across;
      };
    pen.fillStyle = fade(sky.haze, 'ff');
    pen.fillRect(from, h * 0.14, w, h * (0.86 - (-0.1 - VIEW.floor) / VIEW.high) + 1); // down to the road
    // Counted from the right, so that they stay where they are while the edge moves on
    for (let i = 0; w - i * size > from - size; i++) {
      pen.beginPath();
      pen.arc(w - i * size, h * (0.14 + ((i * 7) % 5) * 0.008), size * (0.75 + ((i * 3) % 4) * 0.12), 0, 7);
      pen.fill();
    }
    pen.fillStyle = fade(sky.cloud, '4d');
    for (let row = 0; row < 4; row++)
      for (let i = 0; w - i * size * 3 > from - size * 2; i++) {
        const x = w - (i + (row % 2) / 2 + ((i * 5 + row) % 3) / 9) * size * 3;
        pen.beginPath();
        pen.ellipse(x, h * (0.24 + row * 0.165), size * 1.7, size * (0.5 + ((i + row) % 3) * 0.12), 0, 0, 7);
        pen.fill();
      }
  }
}
