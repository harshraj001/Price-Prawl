/**
 * Every sound on the site, worked out sample by sample, so there are no recordings to load. Struck things (wood, felt,
 * bell, glass, coins) are sums of the ways such a thing really rings. The cat is a throat: pulses and a voice, shaped by
 * its mouth. All notes are from one scale, D major without its fourth and seventh, so any two sounds go together.
 */
export type Track = Float32Array<ArrayBuffer>;

const TURN = Math.PI * 2;
const D3 = 146.83,
  A3 = 220,
  B3 = 246.94,
  D4 = 293.66,
  E4 = 329.63,
  FS4 = 369.99,
  A4 = 440,
  B4 = 493.88,
  D5 = 587.33,
  E5 = 659.26,
  FS5 = 739.99,
  A5 = 880,
  B5 = 987.77,
  D6 = 1174.66;

/** A stretch of silence to put sounds in. The same `seed` always gives the same sound, so it can be tested. */
class Desk {
  track: Track;
  readonly rate: number;
  private seed: number;
  constructor(rate: number, seconds: number, seed: number) {
    this.rate = rate;
    this.track = new Float32Array(Math.ceil(seconds * rate));
    this.seed = (seed * 7919 + 17) % 2147483647;
  }
  /** From 0 to 1. */
  roll(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  /** Around 1, at most `by` away from it. */
  about(by: number): number {
    return 1 + (this.roll() * 2 - 1) * by;
  }
  /** Ends it sooner. */
  cut(seconds: number): void {
    this.track = this.track.slice(0, Math.ceil(seconds * this.rate));
  }
  add(i: number, value: number): void {
    if (i >= 0 && i < this.track.length) this.track[i]! += value;
  }
}

/** A line through points of [time, value], smooth at each of them. */
type Line = readonly (readonly [number, number])[];
function on(line: Line, t: number): number {
  let [from, a] = line[0]!;
  for (const [to, b] of line) {
    if (t <= to) {
      if (to === from) return b;
      const part = (t - from) / (to - from);
      return a + (b - a) * part * part * (3 - 2 * part);
    }
    from = to;
    a = b;
  }
  return a;
}

/** A filter whose pitch may move while it's in use. `band` is as loud as what goes in, at its own pitch. */
class Filter {
  private a = 0;
  private b = 0;
  private g = 0;
  private k = 1;
  private d = 1;
  low = 0;
  band = 0;
  private readonly rate: number;
  constructor(rate: number) {
    this.rate = rate;
  }
  tune(hz: number, q: number): this {
    this.g = Math.tan((Math.PI * Math.min(hz, this.rate * 0.45)) / this.rate);
    this.k = 1 / q;
    this.d = 1 / (1 + this.g * (this.g + this.k));
    return this;
  }
  feed(value: number): void {
    const v = value - this.b,
      band = this.d * (this.a + this.g * v),
      low = this.b + this.g * band;
    this.a = 2 * band - this.a;
    this.b = 2 * low - this.b;
    this.low = low;
    this.band = band * this.k;
  }
}

/* Struck things */

/** What something rings with: how many times its lowest note, how loud, and for how many seconds. */
interface Body {
  rings: readonly (readonly [times: number, loud: number, seconds: number])[];
  /** Seconds the mallet stays on it. Longer is softer. */
  touch: number;
  /** The knock itself: how loud, and how bright. */
  knock: number;
  bright: number;
  /** How much the box under it answers. That's the same for every note, which is what makes them one instrument. */
  box: number;
}
/** What the box rings with: how high, how loud, and for how many seconds. */
const BOX = [
  [205, 0.5, 0.026],
  [415, 0.45, 0.017],
  [690, 0.22, 0.011],
] as const;
/** A wooden bar hit with a woollen mallet. */
const WOOD: Body = {
  rings: [
    [1, 1, 0.13],
    [3.93, 0.17, 0.035],
    [9.4, 0.03, 0.012],
  ],
  touch: 0.0035,
  knock: 1,
  bright: 1000,
  box: 0.55,
};
/** A string or tongue under felt. Round, and it lasts. */
const FELT: Body = {
  rings: [
    [1, 1, 0.3],
    [1.004, 0.35, 0.42],
    [2.003, 0.16, 0.14],
    [3.01, 0.05, 0.07],
  ],
  touch: 0.011,
  knock: 0.5,
  bright: 480,
  box: 0.3,
};
/** The bell on the collar, brass and thumb sized. */
const BELL: Body = {
  rings: [
    [1, 0.75, 0.42],
    [1.006, 0.3, 0.5],
    [2.02, 0.42, 0.26],
    [2.74, 0.26, 0.17],
    [4.13, 0.12, 0.09],
    [5.4, 0.05, 0.05],
  ],
  touch: 0.0014,
  knock: 0.12,
  bright: 2600,
  box: 0,
};
/** A thick jar. It rings a little less with every coin in it. */
const GLASS: Body = {
  rings: [
    [1, 1, 0.09],
    [1.013, 0.5, 0.11],
    [2.32, 0.5, 0.06],
    [4.25, 0.16, 0.03],
  ],
  touch: 0.0009,
  knock: 0.25,
  bright: 2400,
  box: 0.1,
};
/** A coin, which is a small round plate: its rings are nowhere near each other's multiples. */
const COIN: Body = {
  rings: [
    [1, 0.8, 0.12],
    [1.009, 0.45, 0.15],
    [1.73, 0.6, 0.1],
    [2.33, 0.42, 0.07],
    [3.91, 0.12, 0.035],
  ],
  touch: 0.0006,
  knock: 0.2,
  bright: 3200,
  box: 0,
};

/** Strikes something once. Where it's hit is never quite the same place, so neither is its colour. */
function strike(desk: Desk, body: Body, hz: number, at: number, loud: number, lasts = 1): void {
  const { rate } = desk,
    start = Math.round(at * rate),
    touch = body.touch * desk.about(0.2) * rate;
  const rings = [
    ...body.rings.map(([times, part, seconds]) => [
      hz * times * desk.about(times === 1 ? 0.0015 : 0.004),
      part * desk.about(times === 1 ? 0.05 : 0.22),
      seconds * lasts,
    ]),
    ...(body.box ? BOX.map(([high, part, seconds]) => [high * desk.about(0.02), part * body.box, seconds]) : []),
  ] as [number, number, number][];
  for (const [high, part, seconds] of rings) {
    if (high > Math.min(15_000, rate * 0.42)) continue;
    // Turning a point round a circle gives a sine without working one out for every sample
    const fade = Math.exp(-1 / (seconds * rate)),
      cos = Math.cos((TURN * high) / rate) * fade,
      sin = Math.sin((TURN * high) / rate) * fade,
      long = Math.min(desk.track.length - start, seconds * rate * 8);
    let x = loud * part,
      y = 0;
    for (let i = 0; i < long; i++) {
      desk.add(start + i, y * (i < touch ? 0.5 - 0.5 * Math.cos((Math.PI * i) / touch) : 1));
      const next = x * cos - y * sin;
      y = x * sin + y * cos;
      x = next;
    }
  }
  hiss(desk, at, body.touch + 0.03, {
    loud: [
      [0, 0],
      [body.touch, loud * body.knock * 3],
      [body.touch + 0.03, 0],
    ],
    hz: body.bright * desk.about(0.1),
    q: 0.8,
  });
}

/** Air: noise through a filter. */
function hiss(
  desk: Desk,
  at: number,
  seconds: number,
  { loud, hz, q }: { loud: Line; hz: number | Line; q: number },
): void {
  const { rate } = desk,
    start = Math.round(at * rate),
    band = new Filter(rate),
    soft = new Filter(rate);
  for (let i = 0; i < seconds * rate; i++) {
    if (i % 32 === 0) {
      const high = typeof hz === 'number' ? hz : on(hz, i / rate);
      band.tune(high, q);
      soft.tune(high * 2, 0.6);
    }
    band.feed(desk.roll() * 2 - 1);
    soft.feed(band.band);
    desk.add(start + i, soft.low * on(loud, i / rate));
  }
}

/* The cat */

interface Call {
  seconds: number;
  /** How high, in hertz. */
  pitch: Line;
  /** How far the mouth is open, from 0 to 1. Closed is a hum. */
  mouth: Line;
  loud: Line;
  /** How much it rolls its tongue, from 0 to 1. */
  trill?: Line;
  breath?: number;
}
/** What a cat says, from its throat to its lips. */
function say(desk: Desk, at: number, call: Call): void {
  const { rate } = desk,
    start = Math.round(at * rate),
    long = Math.round(call.seconds * rate),
    size = desk.about(0.04), // of the head
    voices = 22,
    gains = new Float64Array(voices),
    steps = new Float64Array(voices),
    STEP = 48,
    air = new Filter(rate),
    throat = new Filter(rate);
  let phase = 0,
    tongue = desk.roll() * 0.3,
    beat = 27,
    drift = 0,
    shake = 1,
    hz = 0;
  for (let i = 0; i < long; i++) {
    const t = i / rate;
    if (i % STEP === 0) {
      const mouth = on(call.mouth, t);
      drift += (desk.roll() * 2 - 1) * 0.0022 - drift * 0.03;
      shake = 1 + drift + 0.006 * Math.sin(TURN * 5.3 * t);
      hz = on(call.pitch, t);
      // Three places where a cat's mouth resonates. Opening it lifts the first and lets the high ones out
      const first = (560 + 600 * mouth) * size,
        second = (1500 + 600 * mouth) * size,
        third = 3150 * size,
        lips = 1150 + 2300 * mouth;
      for (let n = 0; n < voices; n++) {
        const high = hz * (n + 1),
          near = (centre: number, wide: number) => 1 / (1 + ((high - centre) / wide) ** 2),
          want =
            high > Math.min(7500, rate * 0.4)
              ? 0
              : ((n + 1) ** -0.4 *
                  (0.1 + near(first, 230) + (0.25 + 0.5 * mouth) * near(second, 260) + 0.22 * near(third, 420))) /
                (1 + (high / lips) ** 2);
        steps[n] = (want - gains[n]!) / STEP;
      }
      air.tune(second, 1.6);
      throat.tune(first, 1.5);
    }
    // The tongue flutters, a little unevenly, and the voice dips with it
    tongue += beat / rate;
    if (tongue > 1) {
      tongue -= 1;
      beat = 27.5 * desk.about(0.09);
    }
    const roll = call.trill ? on(call.trill, t) : 0,
      shut = roll ? (0.5 + 0.5 * Math.cos(TURN * tongue)) ** 1.6 * roll : 0;
    phase += (hz * shake * (1 - shut * 0.05)) / rate;
    if (phase > 1) phase -= 1;
    let voice = 0;
    // sin(n·x) from the two before it
    const angle = TURN * phase,
      twice = 2 * Math.cos(angle);
    let last = 0,
      sine = Math.sin(angle);
    for (let n = 0; n < voices; n++) {
      gains[n]! += steps[n]!;
      voice += sine * gains[n]!;
      const next = twice * sine - last;
      last = sine;
      sine = next;
    }
    const noise = desk.roll() * 2 - 1;
    air.feed(noise);
    throat.feed(noise);
    desk.add(
      start + i,
      (voice + (air.band * 0.5 + throat.band) * (call.breath ?? 0.05)) * on(call.loud, t) * (1 - shut * 0.88),
    );
  }
}

/** Where a purr resonates: the belly, the chest, and the throat. Phones play little below 200 Hz, so the throat matters. */
const CHEST = [
  [62, 1.4, 0.7],
  [128, 2, 0.75],
  [235, 3.2, 1],
  [370, 4, 1],
  [560, 4.4, 0.8],
  [880, 3.4, 0.3],
  [1450, 2, 0.08],
] as const;
/** One breath in and one out, each a train of soft knocks. It begins and ends in the quiet between two breaths. */
function purr(desk: Desk): void {
  const { rate, track } = desk,
    into = 1.12 * desk.about(0.09),
    gap = 0.075 * desk.about(0.3),
    out = 1.3 * desk.about(0.09),
    phases = [
      { from: 0.05, lasts: into, hz: 25.3 * desk.about(0.02), loud: 1, high: 1.1 },
      { from: 0.05 + into + gap, lasts: out, hz: 22.8 * desk.about(0.02), loud: 0.7, high: 0.93 },
    ];
  const knocks = new Float32Array(track.length),
    size = desk.about(0.03);
  let end = 0;
  const swell = (part: number, first: number): number =>
    Math.min(1, part / first, (1 - part) / 0.24) ** 1.3 * (0.86 + 0.14 * Math.sin(Math.PI * part));
  for (const [n, { from, lasts, hz, loud }] of phases.entries()) {
    end = from + lasts;
    for (let at = from; at < end;) {
      const part = (at - from) / lasts,
        beat = 1 / (hz * (1 + 0.035 * Math.sin(Math.PI * part)) * desk.about(0.065)),
        hard = loud * (0.08 + 0.92 * swell(part, n ? 0.16 : 0.24)) * desk.about(0.17);
      // The throat snaps open, and falls shut again a little later and softer. Each time a puff of air gets through
      for (const [later, share, puff] of [
        [0, 1, 0.0105],
        [0.42 * beat * desk.about(0.12), n ? 0.5 : 0.38, 0.008],
      ] as const) {
        const start = Math.round((at + later) * rate);
        for (let i = 0; i < puff * 5 * rate && start + i < knocks.length; i++) {
          const t = i / rate,
            fade = Math.min(1, t / 0.0035) ** 2 * Math.exp(-t / puff);
          knocks[start + i]! += hard * share * fade * (0.4 + (desk.roll() * 2 - 1) * 1.5);
        }
      }
      at += beat;
    }
  }
  const [first, second] = phases as [(typeof phases)[0], (typeof phases)[0]],
    filters = CHEST.map(() => new Filter(rate)),
    air = new Filter(rate),
    lips = new Filter(rate).tune(1500, 0.6); // it purrs with its mouth shut
  let flat = 0;
  for (let i = 0; i < track.length; i++) {
    const t = i / rate;
    if (i % 64 === 0) {
      const turn = Math.max(0, Math.min(1, (t - first.from - first.lasts) / gap)),
        high = (first.high + (second.high - first.high) * turn) * size;
      filters.forEach((filter, n) => filter.tune(CHEST[n]![0] * (n > 1 ? high : 1), CHEST[n]![1]));
      air.tune(1250 * high, 0.9);
    }
    flat += (knocks[i]! - flat) * 0.002; // what doesn't move can't be heard
    let value = 0;
    filters.forEach((filter, n) => {
      filter.feed(knocks[i]! - flat);
      value += filter.band * CHEST[n]![2];
    });
    const { from, lasts, loud } = t < second.from - gap / 2 ? first : second,
      part = (t - from) / lasts;
    air.feed(desk.roll() * 2 - 1);
    lips.feed(value + air.band * 0.05 * loud * (part > 0 && part < 1 ? 0.2 + 0.8 * swell(part, 0.3) : 0.2));
    track[i] = Math.tanh(lips.low * 1.5); // flesh gives way, so the hardest knocks are rounded off
  }
  desk.cut(end + 0.11);
}
/** A hand through fur: thousands of hairs, each letting go for itself. It goes round and round. */
function fur(desk: Desk): void {
  const { rate, track } = desk,
    long = track.length,
    band = new Filter(rate).tune(1500, 0.6),
    soft = new Filter(rate).tune(2600, 0.6);
  const hairs = new Float32Array(long);
  for (let i = 0; i < long; i++) hairs[i] = (desk.roll() * 2 - 1) * 0.35;
  for (let n = 0; n < (long / rate) * 420; n++) {
    const at = Math.floor(desk.roll() * long),
      loud = desk.roll() ** 3 * 2.4,
      lets = (0.0008 + desk.roll() * 0.002) * rate;
    for (let i = 0; i < lets * 5; i++) hairs[(at + i) % long]! += loud * Math.exp(-i / lets) * (desk.roll() * 2 - 1);
  }
  // Once round without listening, so that the filters are the same at the end as at the start
  for (let i = -4000; i < long; i++) {
    band.feed(hairs[(i + long) % long]!);
    soft.feed(band.band);
    if (i >= 0) track[i] = soft.low;
  }
}

/** A paw on a roof. */
function paw(desk: Desk, body: Body, hz: number, ring: number): void {
  const at = 0.002;
  strike(desk, { ...body, knock: 0.9, bright: 620, box: 0.12 }, hz * desk.about(0.06), at, ring);
  // the pad first, and then the weight on it
  hiss(desk, at, 0.06, { loud: [[0, 0], [0.006, 2.2], [0.06, 0]], hz: 520 * desk.about(0.12), q: 0.9 }); // prettier-ignore
  strike(desk, { ...FELT, box: 0.15 }, 190 * desk.about(0.07), at + 0.006, 0.16, 0.05);
}
/** Coins falling into the jar: the first ring, a bounce or two on the glass, and the rest settling. */
function coins(desk: Desk, count: number): void {
  for (let n = 0; n < count; n++) {
    const hz = (count > 1 ? 2350 : 2750) * desk.about(0.09);
    let at = 0.004 + (n ? n * 0.075 * desk.about(0.45) : 0),
      wait = 0.105 * desk.about(0.2),
      loud = (n ? 0.75 : 1) * desk.about(0.15);
    for (let bounce = 0; bounce < (count > 1 ? 2 : 3) && loud > 0.08; bounce++) {
      strike(desk, COIN, hz * desk.about(0.004), at, loud, bounce ? 0.7 : 1);
      strike(desk, GLASS, (count > 1 ? 1180 : 1320) * desk.about(0.02), at + 0.001, loud * (bounce ? 0.35 : 0.6));
      at += wait;
      wait *= 0.56;
      loud *= 0.42;
    }
  }
  if (count > 1) strike(desk, WOOD, D4, 0.012, 0.35);
}
type Note = readonly [at: number, hz: number, loud: number];
const tune = (desk: Desk, body: Body, notes: readonly Note[], lasts = 1): void => {
  // Nobody plays exactly on the beat, or every note as loud as the one before
  for (const [at, hz, loud] of notes)
    strike(desk, body, hz, 0.004 + at * desk.about(0.05), loud * desk.about(0.08), lasts);
};

interface Recipe {
  seconds: number;
  /** In LUFS, over its loudest 400 ms. What is heard often is quieter. */
  loud: number;
  /** How much of the room is in it, from 0 to 1. */
  room: number;
  /** How many different ones to have ready. */
  kinds: number;
  make: (desk: Desk, kind: number) => void;
}
const recipe = (
  seconds: number,
  loud: number,
  room: number,
  kinds: number,
  make: Recipe['make'],
): Recipe => ({ seconds, loud, room, kinds, make }); // prettier-ignore

export const SOUNDS = {
  /* Under every button: the finger going down, and coming up again */
  press: recipe(0.09, -39, 0.15, 4, (desk) => strike(desk, WOOD, 310 * desk.about(0.05), 0.002, 0.7, 0.12)),
  tap: recipe(0.16, -32, 0.3, 4, (desk) => strike(desk, WOOD, D5 * desk.about(0.02), 0.002, 1, 0.2)),
  tick: recipe(0.05, -42, 0.1, 4, (desk) => strike(desk, { ...WOOD, box: 0.2 }, A5 * desk.about(0.04), 0.001, 1, 0.09)),
  open: recipe(0.5, -29, 0.5, 2, (desk) => tune(desk, WOOD, [[0, A4, 0.8], [0.075, D5, 1]])), // prettier-ignore
  close: recipe(0.5, -31, 0.5, 2, (desk) => tune(desk, WOOD, [[0, D5, 0.8], [0.07, A4, 1]])), // prettier-ignore
  copy: recipe(0.4, -29, 0.4, 2, (desk) => {
    // a sheet coming off a pad, and put down
    hiss(desk, 0, 0.1, { loud: [[0, 0], [0.05, 0.7], [0.1, 0]], hz: [[0, 900], [0.1, 2100]], q: 1.1 }); // prettier-ignore
    tune(desk, WOOD, [[0.085, FS5, 0.9], [0.15, FS5, 0.5]], 0.7); // prettier-ignore
  }),
  evening: recipe(1.3, -28, 0.8, 2, (desk) => tune(desk, FELT, [[0, A4, 0.8], [0.12, FS4, 0.8], [0.25, D4, 1], [0.25, D3, 0.6]])), // prettier-ignore
  morning: recipe(1.3, -28, 0.8, 2, (desk) => tune(desk, FELT, [[0, D4, 0.8], [0.11, FS4, 0.8], [0.22, A4, 0.9], [0.34, D5, 0.9]])), // prettier-ignore
  coat: recipe(0.6, -29, 0.4, 3, (desk, kind) => {
    // shaken out, and on
    for (const [n, at] of [0, 0.085, 0.165].entries())
      hiss(desk, at, 0.12, { loud: [[0, 0], [0.04, 0.55 - n * 0.12], [0.12, 0]], hz: [[0, 700], [0.05, 1500], [0.12, 800]], q: 0.8 }); // prettier-ignore
    tune(desk, WOOD, [[0.21, [D5, E5, FS5][kind]!, 0.8]]);
  }),
  saved: recipe(1.6, -25, 0.7, 2, (desk) => {
    // the bell on the collar swings twice, over a low note that means it's settled
    tune(desk, BELL, [[0, D6 * 1.5, 0.34], [0.09, D6 * 1.5, 0.5], [0.23, D6 * 1.5, 0.2]]); // prettier-ignore
    tune(desk, FELT, [[0.0, D4, 0.7], [0.09, A4, 0.8], [0.09, D5, 0.5]], 1.2); // prettier-ignore
  }),
  undo: recipe(0.6, -29, 0.5, 2, (desk) => {
    hiss(desk, 0, 0.16, { loud: [[0, 0], [0.09, 0.5], [0.16, 0]], hz: [[0, 1500], [0.16, 600]], q: 1.2 }); // prettier-ignore
    tune(desk, WOOD, [[0.05, FS5, 0.7], [0.12, D5, 0.8], [0.19, A4, 1]]); // prettier-ignore
  }),
  sorry: recipe(1.1, -28, 0.6, 2, (desk) => tune(desk, FELT, [[0, B3, 0.9], [0.17, A3, 1], [0.17, FS4, 0.18]], 0.8)), // prettier-ignore
  drop: recipe(1.6, -25, 0.7, 2, (desk) => {
    // down the stairs, and there's the bell
    tune(desk, WOOD, [[0, A5, 0.6], [0.085, FS5, 0.7], [0.17, D5, 0.8], [0.255, A4, 1]]); // prettier-ignore
    tune(desk, BELL, [[0.4, D6, 0.5]]);
    tune(desk, FELT, [[0.4, D4, 0.6], [0.4, FS4, 0.4]]); // prettier-ignore
  }),
  notified: recipe(1.4, -25, 0.7, 2, (desk) => tune(desk, BELL, [[0, A5, 0.7], [0.16, D6, 0.8]], 1.1)), // prettier-ignore

  /* The cat */
  purr: recipe(2.75, -25, 0.12, 5, purr),
  fur: recipe(2, -36, 0, 1, fur),
  trill: recipe(0.5, -29, 0.35, 4, (desk, kind) => {
    const high = [430, 480, 395, 455][kind]! * desk.about(0.03),
      long = [0.3, 0.24, 0.34, 0.28][kind]!;
    say(desk, 0.005, {
      seconds: long,
      pitch: [[0, high], [long * 0.55, high * 1.16], [long * 0.85, high * 1.5], [long, high * 1.42]],
      mouth: [[0, 0.05], [long * 0.6, 0.22], [long * 0.85, 0.5], [long, 0.15]],
      loud: [[0, 0], [0.03, 0.75], [long * 0.75, 1], [long, 0]],
      trill: [[0, 1], [long * 0.6, 0.95], [long * 0.85, 0.15], [long, 0]],
      breath: 0.12,
    }); // prettier-ignore
  }),
  /** "mrrp?" */
  ask: recipe(0.65, -27, 0.4, 3, (desk, kind) => {
    const high = [385, 420, 360][kind]! * desk.about(0.03),
      long = [0.4, 0.36, 0.46][kind]!;
    say(desk, 0.005, {
      seconds: long,
      pitch: [[0, high * 1.02], [long * 0.35, high], [long * 0.7, high * 1.3], [long, high * [1.95, 1.8, 2.05][kind]!]],
      mouth: [[0, 0], [long * 0.35, 0.08], [long * 0.75, 0.55], [long * 0.93, 0.35], [long, 0]],
      loud: [[0, 0], [0.045, 0.6], [long * 0.4, 0.75], [long * 0.75, 1], [long * 0.93, 0.7], [long, 0]],
      trill: [[0, 0], [0.06, 0.85], [long * 0.5, 0.9], [long * 0.68, 0], [long, 0]],
      breath: 0.09,
    }); // prettier-ignore
  }),
  /** Pleased: up, over, and gone. */
  chirp: recipe(0.6, -26, 0.45, 3, (desk, kind) => {
    const high = [560, 610, 525][kind]! * desk.about(0.03),
      long = [0.21, 0.18, 0.24][kind]!,
      one = (at: number, up: number, loud: number) =>
        say(desk, at, {
          seconds: long,
          pitch: [[0, high * up * 0.86], [long * 0.45, high * up * 1.24], [long, high * up * 0.98]],
          mouth: [[0, 0.1], [long * 0.45, 0.72], [long, 0.12]],
          loud: [[0, 0], [0.028, loud * 0.8], [long * 0.5, loud], [long, 0]],
          trill: [[0, 0.8], [long * 0.4, 0.35], [long * 0.55, 0], [long, 0]],
          breath: 0.08,
        }); // prettier-ignore
    if (kind < 2) one(0.004, 0.9, 0.62);
    one(kind < 2 ? long * 1.15 : 0.004, 1.08, 1);
  }),
  /** Asleep, and it means to stay that way. */
  sigh: recipe(1.6, -31, 0.4, 3, (desk, kind) => {
    const inward = [0.38, 0.3, 0.45][kind]!,
      long = [0.95, 0.85, 1.05][kind]!,
      nose = 620 * desk.about(0.06),
      high = 268 * desk.about(0.05);
    hiss(desk, 0, inward, {
      loud: [
        [0, 0],
        [inward * 0.7, 0.5],
        [inward, 0],
      ],
      hz: [
        [0, nose],
        [inward, nose * 1.55],
      ],
      q: 1.3,
    });
    hiss(desk, inward + 0.05, long, {
      loud: [
        [0, 0],
        [0.13, 1],
        [long * 0.45, 0.5],
        [long, 0],
      ],
      hz: [
        [0, nose * 1.35],
        [long, nose * 0.7],
      ],
      q: 1.4,
    });
    say(desk, inward + 0.07, {
      seconds: long * 0.62,
      pitch: [[0, high * 1.12], [long * 0.12, high * 1.18], [long * 0.62, high * 0.76]],
      mouth: [[0, 0.12], [long * 0.62, 0]],
      loud: [[0, 0], [0.1, 0.36], [long * 0.3, 0.2], [long * 0.62, 0]],
      breath: 0.15,
    }); // prettier-ignore
  }),

  /* The jar */
  coin: recipe(0.9, -26, 0.4, 4, (desk) => coins(desk, 1)),
  coins: recipe(1.3, -24, 0.5, 3, (desk) => coins(desk, 6)),
  glass: recipe(0.4, -33, 0.4, 3, (desk) => strike(desk, GLASS, 1320 * desk.about(0.03), 0.002, 1, 1.3)),

  /* The street */
  tin: recipe(0.2, -36, 0.25, 4, (desk) =>
    paw(desk, { ...GLASS, rings: [[1, 1, 0.035], [1.58, 0.7, 0.03], [2.41, 0.4, 0.02], [3.7, 0.15, 0.012]], touch: 0.003 }, 520, 0.4)), // prettier-ignore
  plaster: recipe(0.14, -37, 0.2, 4, (desk) => paw(desk, WOOD, 250, 0.12)),
  wood: recipe(0.18, -36, 0.25, 4, (desk) => paw(desk, { ...WOOD, rings: [[1, 1, 0.035], [2.7, 0.35, 0.02]] }, 330, 0.7)), // prettier-ignore
  hop: recipe(0.3, -34, 0.3, 3, (desk) => {
    hiss(desk, 0, 0.13, { loud: [[0, 0], [0.05, 0.6], [0.13, 0]], hz: [[0, 420], [0.13, 980]], q: 1.2 }); // prettier-ignore
    strike(desk, FELT, 190 * desk.about(0.05), 0.15, 0.22, 0.08);
    hiss(desk, 0.15, 0.05, { loud: [[0, 0], [0.006, 1.6], [0.05, 0]], hz: 520, q: 0.9 }); // prettier-ignore
  }),
  fish: recipe(0.8, -27, 0.4, 2, (desk) => {
    // one bite, wet and small, and a word about it
    hiss(desk, 0, 0.05, { loud: [[0, 0], [0.008, 1.3], [0.05, 0]], hz: [[0, 1300], [0.05, 520]], q: 1.8 }); // prettier-ignore
    strike(desk, WOOD, B4, 0.006, 0.6, 0.3);
    say(desk, 0.11, {
      seconds: 0.3,
      pitch: [[0, 470], [0.14, 610], [0.3, 500]],
      mouth: [[0, 0], [0.15, 0.35], [0.3, 0]],
      loud: [[0, 0], [0.04, 0.7], [0.16, 1], [0.3, 0]],
      trill: [[0, 0.9], [0.18, 0.6], [0.3, 0.3]],
    }); // prettier-ignore
  }),

  /* The game */
  ready: recipe(0.9, -27, 0.5, 2, (desk) => tune(desk, WOOD, [[0, D5, 0.6], [0.11, D5, 0.6], [0.22, A5, 1]])), // prettier-ignore
  pounce: recipe(0.55, -26, 0.4, 3, (desk) => {
    hiss(desk, 0, 0.24, { loud: [[0, 0], [0.12, 1.2], [0.24, 0]], hz: [[0, 420], [0.13, 1350], [0.24, 600]], q: 1.4 }); // prettier-ignore
    strike(desk, { ...FELT, box: 1 }, 175 * desk.about(0.05), 0.24, 0.5, 0.12);
    hiss(desk, 0.24, 0.09, { loud: [[0, 0], [0.006, 2.4], [0.09, 0]], hz: 560, q: 0.8 }); // prettier-ignore
  }),
  missed: recipe(1.2, -27, 0.6, 2, (desk) => tune(desk, FELT, [[0, FS4, 0.8], [0.15, E4, 0.8], [0.32, B3, 1]], 0.8)), // prettier-ignore
  nearly: recipe(1.1, -27, 0.6, 2, (desk) => tune(desk, WOOD, [[0, A4, 0.8], [0.12, B4, 0.8], [0.24, A4, 1]], 1.6)), // prettier-ignore
  nice: recipe(1.4, -25, 0.7, 2, (desk) => {
    tune(desk, WOOD, [[0, A4, 0.8], [0.09, D5, 0.8], [0.18, FS5, 0.9], [0.27, A5, 1]], 1.7); // prettier-ignore
    tune(desk, FELT, [[0.27, D4, 0.6]]);
  }),
  perfect: recipe(2, -23, 0.8, 2, (desk) => {
    tune(desk, WOOD, [[0, D5, 0.8], [0.08, FS5, 0.8], [0.16, A5, 0.9], [0.24, B5, 0.9], [0.34, D6, 1]], 1.8); // prettier-ignore
    tune(desk, FELT, [[0, D4, 0.5], [0.34, D4, 0.6], [0.34, A4, 0.6], [0.34, FS5, 0.4]], 1.3); // prettier-ignore
    tune(desk, BELL, [[0.34, D6 * 1.5, 0.3], [0.45, D6 * 2, 0.22], [0.58, D6 * 1.5, 0.16]]); // prettier-ignore
  }),
  finale: recipe(3.4, -23, 0.9, 1, (desk) => {
    tune(desk, WOOD, [[0, D5, 0.8], [0.16, E5, 0.7], [0.32, FS5, 0.8], [0.64, A5, 0.9], [0.8, FS5, 0.7], [0.96, B5, 0.9], [1.28, A5, 0.8], [1.44, D6, 1]], 1.8); // prettier-ignore
    tune(desk, FELT, [[0, D4, 0.7], [0.32, A4, 0.45], [0.64, B3, 0.7], [0.96, FS4, 0.45], [1.28, A3, 0.6], [1.44, D4, 0.8], [1.44, FS4, 0.5]], 1.5); // prettier-ignore
    tune(desk, BELL, [[1.44, D6 * 1.5, 0.22], [1.62, D6 * 2, 0.16]]); // prettier-ignore
  }),
  lullaby: recipe(3, -26, 0.9, 1, (desk) => {
    tune(desk, FELT, [[0, FS5, 0.6], [0.24, E5, 0.6], [0.48, D5, 0.7], [0.96, A4, 0.7], [1.2, B4, 0.6], [1.44, A4, 0.8]], 1.3); // prettier-ignore
    tune(desk, FELT, [[0, D4, 0.6], [0.48, B3, 0.5], [0.96, FS4, 0.4], [1.44, D4, 0.7], [1.44, D3, 0.6]], 1.6); // prettier-ignore
  }),
} satisfies Record<string, Recipe>;
export type Sound = keyof typeof SOUNDS;

/** How loud a sound seems, in LUFS, over its loudest 400 ms. */
export function loudness(track: Float32Array, rate: number): number {
  const size = Math.round(rate * 0.4),
    head = new Filter(rate).tune(1500, 0.6),
    feet = new Filter(rate).tune(55, 0.5),
    heard = new Float64Array(track.length);
  let sum = 0,
    most = 0;
  for (let i = 0; i < track.length + size; i++) {
    if (i < track.length) {
      // ears hear little that's low, and a bit more of what's high
      head.feed(track[i]!);
      const value = head.low + (track[i]! - head.low) * 1.585;
      feet.feed(value);
      heard[i] = (value - feet.low - feet.band) ** 2;
      sum += heard[i]!;
    }
    if (i >= size) sum -= heard[i - size] ?? 0;
    most = Math.max(most, sum);
  }
  return -0.691 + 10 * Math.log10((2 * most) / size + 1e-12);
}

/** Makes one of the `kinds` of a sound, as loud as it should be. */
export function make(sound: Sound, rate: number, kind = 0, seed = kind + 1): Track {
  const { seconds, loud, make: fill } = SOUNDS[sound] as Recipe,
    desk = new Desk(rate, seconds, seed);
  fill(desk, kind);
  const { track } = desk,
    gain = 10 ** ((loud - loudness(track, rate)) / 20),
    tail = sound === 'fur' ? 0 : Math.round(rate * Math.min(0.03, seconds * 0.2));
  for (let i = 0; i < track.length; i++) {
    const left = track.length - 1 - i;
    track[i]! *= gain * (left < tail ? (left / tail) ** 2 : 1) * (tail && i < 24 ? i / 24 : 1);
  }
  return track;
}

/** The room everything is in: small, with soft walls. For each ear, what comes back from a single click. */
export function room(rate: number): [Track, Track] {
  const long = Math.round(rate * 0.34);
  return [1, 2].map((seed) => {
    const desk = new Desk(rate, 0.34, seed + 40),
      walls = new Filter(rate);
    for (const at of [0.0071, 0.0113, 0.0167, 0.0229]) desk.add(Math.round(at * desk.about(0.12) * rate), 0.5 - at * 9);
    for (let i = 0; i < long; i++) {
      const t = i / rate;
      if (i % 64 === 0) walls.tune(3400 * Math.exp(-t * 7) + 700, 0.6); // the high notes are swallowed first
      walls.feed(desk.track[i]! + (desk.roll() * 2 - 1) * 0.11 * Math.min(1, t / 0.012) * Math.exp(-t / 0.06));
      desk.track[i] = walls.low * Math.min(1, ((long - i) / rate) * 40);
    }
    return desk.track;
  }) as [Track, Track];
}
