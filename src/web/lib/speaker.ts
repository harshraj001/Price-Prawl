import { settings, subscribe } from './settings';
import type { Sound } from './sounds';
import type { Made, Order } from './sounds.worker';

/*
 * Plays the sounds. They're off until someone turns them on, and nothing is loaded or made before the first press after
 * that. Everything goes through one small room and one soft ceiling, which nothing gets louder than.
 */
interface Desk {
  ctx: AudioContext;
  out: GainNode;
  room: AudioNode;
  worker: Worker;
}
interface Ready {
  buffer: AudioBuffer;
  room: number;
}
let desk: Desk | null = null,
  pressed = false,
  /** Goes up whenever everything has to be quiet, and whatever was on its way then never plays. */
  hush = 0,
  resting = 0,
  woken = 0,
  quiet = false, // turned all the way down
  spoke = 0;
const shelf = new Map<string, Promise<Ready>>(),
  waiting = new Map<string, (made: Made) => void>(),
  kinds = new Map<Sound, number>(),
  upNext = new Map<Sound, number>(),
  last = new Map<Sound, number>(),
  playing = new Set<AudioBufferSourceNode>();

const id = ({ sound, kind }: Pick<Order, 'sound' | 'kind'>): string => `${sound} ${kind}`;
function order(ctx: AudioContext, worker: Worker, sound: Order['sound'], kind = 0): Promise<Ready> {
  const key = id({ sound, kind });
  let ready = shelf.get(key);
  if (!ready) {
    ready = new Promise<Made>((done) => {
      waiting.set(key, done);
      worker.postMessage({ sound, kind, rate: ctx.sampleRate } satisfies Order);
    }).then((made) => {
      const buffer = ctx.createBuffer(made.ears.length, made.ears[0]!.length, ctx.sampleRate);
      made.ears.forEach((ear, side) => buffer.copyToChannel(ear, side));
      if (sound !== 'room') kinds.set(sound, made.kinds);
      return { buffer, room: made.room };
    });
    shelf.set(key, ready);
  }
  return ready;
}

/** How loud the room is, next to what's in it. */
export const ECHO = 0.9;
/** Straight until half way up, and then it bends, so that many sounds at once don't crackle. */
const CEILING = Float32Array.from({ length: 2049 }, (_, i) => {
  const x = i / 1024 - 1,
    loud = Math.abs(x);
  return Math.sign(x) * (loud < 0.4 ? loud : 0.4 + 0.29 * Math.tanh((loud - 0.4) / 0.29));
});
/** What every sound goes through on its way out. Returns the way in, and the way in through the room. */
export function build(ctx: BaseAudioContext): { out: GainNode; room: ConvolverNode } {
  const out = ctx.createGain(),
    ceiling = ctx.createWaveShaper(),
    room = ctx.createConvolver();
  ceiling.curve = CEILING;
  room.connect(out);
  out.connect(ceiling).connect(ctx.destination);
  return { out, room };
}
function setUp(): Desk | null {
  if (typeof AudioContext === 'undefined' || typeof Worker === 'undefined') return null;
  try {
    const ctx = new AudioContext(),
      worker = new Worker(new URL('./sounds.worker.ts', import.meta.url), { type: 'module' }),
      { out, room } = build(ctx);
    worker.addEventListener('message', ({ data }: MessageEvent<Made>) => {
      waiting.get(id(data))?.(data);
      waiting.delete(id(data));
    });
    void order(ctx, worker, 'room').then(({ buffer }) => (room.buffer = buffer));
    // What comes first, so that it isn't late the first time
    for (const sound of ['tap', 'press', 'purr', 'fur', 'trill', 'open', 'close'] as const)
      void order(ctx, worker, sound);
    return { ctx, out, room, worker };
  } catch {
    return null; // some browsers have no sound to give, and that's fine
  }
}
/** Wakes the speaker, if there may be sound now. */
function wake(): Desk | null {
  if (!settings().sound || !pressed || document.hidden) return null;
  desk ??= setUp();
  if (!desk) return null;
  const { ctx, out } = desk;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  if (quiet) {
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.004);
    quiet = false;
  }
  woken++;
  rest();
  return desk;
}
/** Switches the speaker off once nothing has played for a while. It costs a little battery even in silence. */
function rest(): void {
  clearTimeout(resting);
  resting = window.setTimeout(() => {
    if (playing.size) rest();
    else void desk?.ctx.suspend();
  }, 3000);
}
/** Everything stops at once, but without a click. */
function silence(): void {
  hush++;
  purr = null;
  clearTimeout(calming);
  if (!desk) return;
  const { ctx, out } = desk,
    before = woken,
    were = [...playing];
  quiet = true;
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.006);
  setTimeout(() => {
    for (const source of were) source.stop();
    if (before === woken) void ctx.suspend();
  }, 40);
}
subscribe(() => {
  if (!settings().sound) silence();
});
addEventListener('visibilitychange', () => {
  if (document.hidden) silence();
});

/** Which of a sound's kinds comes now. Never the same twice in a row, and the one after it is made ahead of time. */
function take({ ctx, worker }: Desk, sound: Sound): Promise<Ready> {
  const kind = upNext.get(sound) ?? 0,
    ready = order(ctx, worker, sound, kind);
  void ready.then(() => {
    const many = kinds.get(sound) ?? 1;
    upNext.set(sound, many > 1 ? (kind + 1 + Math.floor(Math.random() * (many - 1))) % many : 0);
    void order(ctx, worker, sound, upNext.get(sound));
  });
  return ready;
}
/** Starts a buffer, and forgets it when it's over. */
function start(ctx: AudioContext, buffer: AudioBuffer, into: AudioNode, at = 0): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(into);
  playing.add(source);
  source.addEventListener('ended', () => {
    playing.delete(source);
    source.disconnect();
  });
  source.start(at);
  return source;
}

/** These have no note to be out of tune with, so they may be a little higher or lower each time. */
const LOOSE = new Set<Sound>(['press', 'tap', 'tick', 'trill', 'ask', 'chirp', 'sigh', 'coin', 'coins', 'glass', 'tin', 'plaster', 'wood', 'hop', 'fish', 'pounce']); // prettier-ignore
/** The least time between two of the same, in milliseconds. */
const APART: Partial<Record<Sound, number>> = {
  tick: 70,
  tap: 45,
  press: 45,
  tin: 70,
  plaster: 70,
  wood: 70,
  coin: 60,
};

/** Plays a sound once, if sounds are on. */
export function play(sound: Sound, { loud = 1, pitch = 1 }: { loud?: number; pitch?: number } = {}): void {
  const now = performance.now(),
    at = wake();
  if (sound !== 'press') spoke = now;
  if (!at || playing.size > 14 || now - (last.get(sound) ?? -1e6) < (APART[sound] ?? 150)) return;
  last.set(sound, now);
  const mine = hush,
    { ctx, out, room } = at;
  void take(at, sound).then(({ buffer, room: far }) => {
    if (mine !== hush || performance.now() - now > 600) return; // too late to belong to anything
    const level = ctx.createGain(),
      tone = ctx.createBiquadFilter(),
      send = ctx.createGain();
    level.gain.value = loud * 10 ** ((Math.random() * 2 - 1.4) / 20);
    tone.type = 'highshelf';
    tone.frequency.value = 2400;
    tone.gain.value = Math.random() * -4;
    send.gain.value = far * ECHO;
    level.connect(tone).connect(out);
    tone.connect(send).connect(room);
    start(ctx, buffer, level).playbackRate.value =
      pitch * (1 + (Math.random() * 2 - 1) * (LOOSE.has(sound) ? 0.03 : 0.003));
  });
}
/* Petting */

interface Purr {
  level: GainNode;
  tone: BiquadFilterNode;
  brush: GainNode;
  hair: BiquadFilterNode;
  /** When the breath that is under way is over. */
  until: number;
}
let purr: Purr | null = null,
  full = 0, // how content it is, from 0 to 1
  hand = 0, // how fast the hand goes, in pixels per millisecond
  moved = 0,
  word = 0, // when it next says something
  lifted = 0,
  calming = 0;

function begin(at: Desk): Purr {
  const { ctx, out, room, worker } = at,
    level = ctx.createGain(),
    tone = ctx.createBiquadFilter(),
    brush = ctx.createGain(),
    hair = ctx.createBiquadFilter(),
    send = ctx.createGain(),
    mine: Purr = { level, tone, brush, hair, until: 0 };
  level.gain.value = brush.gain.value = 0;
  tone.frequency.value = 600;
  tone.Q.value = 0.4;
  hair.frequency.value = 1200;
  hair.Q.value = 0.3;
  send.gain.value = 0.12 * ECHO;
  tone.connect(level).connect(out);
  level.connect(send).connect(room);
  hair.connect(brush).connect(out);
  void order(ctx, worker, 'fur').then(({ buffer }) => {
    if (purr !== mine) return;
    start(ctx, buffer, hair).loop = true;
  });
  purr = mine;
  void breathe(at, mine);
  return mine;
}
/** One breath after another, each a little faster or slower than the last, for as long as it purrs. */
async function breathe(at: Desk, mine: Purr): Promise<void> {
  const { ctx } = at;
  while (purr === mine) {
    const { buffer } = await take(at, 'purr');
    if (purr !== mine) return;
    const speed = 0.97 + Math.random() * 0.06,
      from = Math.max(ctx.currentTime + 0.01, mine.until);
    start(ctx, buffer, mine.tone, from).playbackRate.value = speed;
    mine.until = from + buffer.duration / speed - 0.02;
    // The next one is booked well before it's due, because the page may be busy just then
    await new Promise((done) => setTimeout(done, (mine.until - ctx.currentTime - 0.8) * 1000));
  }
}
/** A hand went over the cat, this many pixels. It purrs, and the longer and gentler the hand, the fuller. */
export function stroking(pixels: number): void {
  const at = wake();
  if (!at) return;
  const { ctx } = at,
    now = performance.now(),
    since = Math.min(250, now - moved);
  if (!purr) {
    full = hand = 0;
    word = now + 3000 + Math.random() * 4000;
  }
  const { level, tone, brush, hair } = (purr ??= begin(at)),
    t = ctx.currentTime + 0.01;
  moved = now;
  hand += (Math.min(4, pixels / Math.max(8, since)) - hand) * 0.35;
  full = Math.min(1, full + (since / 4500) * (hand < 1.5 ? 1 : 0.3));
  // Each change glides on from wherever the last one got to. Taking one back half way would be a step, and a click
  level.gain.setTargetAtTime(0.5 + 0.5 * full, t, 0.22);
  tone.frequency.setTargetAtTime(650 + 2600 * full ** 1.5, t, 0.3);
  brush.gain.setTargetAtTime(Math.min(1, hand / 1.4) ** 0.8, t, 0.035);
  hair.frequency.setTargetAtTime(1100 + 1500 * Math.min(1, hand / 2.5), t, 0.05);
  if (now > word) {
    word = now + 6000 + Math.random() * 8000;
    play(Math.random() < 0.7 ? 'trill' : 'chirp', { loud: 0.6 });
  }
  // The fur is only heard while the hand really moves
  clearTimeout(lifted);
  lifted = window.setTimeout(() => brush.gain.setTargetAtTime(0, ctx.currentTime + 0.01, 0.07), 90);
  clearTimeout(calming);
  calming = window.setTimeout(calm, 280);
}
/** The hand is gone. It purrs on for a moment, softer and softer. */
function calm(): void {
  if (!purr || !desk) return;
  const mine = purr,
    { ctx } = desk,
    were = [...playing];
  mine.level.gain.setTargetAtTime(0, ctx.currentTime, 0.55);
  mine.tone.frequency.setTargetAtTime(500, ctx.currentTime, 0.8);
  calming = window.setTimeout(() => {
    if (purr !== mine) return;
    purr = null;
    for (const source of were) if (source.loop) source.stop();
    // A breath that's still going can't be heard any more, and stops when nothing is left to listen
    setTimeout(() => mine.level.disconnect(), 50);
  }, 3200);
}

/* Paws on a roof, wherever the cat is walked */
let walked = 0;
/** The cat went this far over a roof, in units of the city. There's a paw for every step. */
export function pacing(far: number, roof: 'tin' | 'plaster' | 'wood'): void {
  walked += far;
  if (walked < 0.62) return;
  walked = 0;
  play(roof, { loud: 0.75 + Math.random() * 0.25 });
}

/* Under every button and link. A sound of its own takes the place of this one */
const under = (event: Event): boolean => {
  const button = (event.target as Element | null)?.closest?.('button, summary, a[href]');
  return !!button && !button.matches('.cat, .skip, [aria-disabled="true"]');
};
const press = (): void => {
  if (pressed) return;
  pressed = true;
  wake();
};
addEventListener(
  'pointerdown',
  (event) => {
    if (event.pointerType !== 'mouse' || event.button) return; // a finger that comes down may be about to scroll
    press();
    if (under(event)) play('press');
  },
  { passive: true, capture: true },
);
addEventListener('keydown', press, { passive: true, capture: true });
addEventListener('pointerup', press, { passive: true, capture: true });
addEventListener('click', (event) => {
  press();
  if (!under(event)) return;
  wake(); // some browsers only allow it right here
  setTimeout(() => {
    if (spoke < event.timeStamp) play('tap');
  }, 12);
});
