/** Every sound on the site, worked out sample by sample, so there are no recordings to load. Each is a left and a right channel. */
export type Sound = 'tap' | 'coin' | 'win' | 'miss' | 'purr';
export type Channels = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];

const TURN = Math.PI * 2;
/** Samples per second. None of these sounds goes high, so fewer than usual are enough, and quick to work out. */
export const rateOf = (sound: Sound): number => (sound === 'purr' ? 12_000 : 24_000);
/** How much of each new sample gets through a filter that keeps what is below `hz`. */
const below = (hz: number, rate: number): number => 1 - Math.exp((-TURN * hz) / rate);
/** The same "random" numbers every time, so a sound can be tested. */
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** What a plucked metal tongue on a wooden box is made of: how high, how loud, and how long it rings in seconds. */
const TONES = [
  { times: 1, loud: 1, rings: 0.42 },
  { times: 2, loud: 0.2, rings: 0.2 },
  { times: 3.01, loud: 0.05, rings: 0.11 },
  { times: 5.43, loud: 0.07, rings: 0.035 },
];
/** Plucks one note into the track. */
function pluck(track: Float32Array, rate: number, hz: number, at: number, loud: number): void {
  const start = Math.round(at * rate),
    lasts = Math.sqrt(520 / hz); // low notes ring longer
  for (const { times, loud: part, rings } of TONES) {
    const high = hz * times;
    if (high > 7000) continue;
    for (let i = 0; start + i < track.length; i++) {
      const t = i / rate,
        fade = Math.exp(-t / (rings * lasts));
      if (fade < 0.0004) break;
      track[start + i]! += loud * part * fade * Math.min(1, t / 0.004) * Math.sin(TURN * high * t);
    }
  }
  // the thumb on the wood
  for (let i = 0; i < rate * 0.05 && start + i < track.length; i++) {
    const t = i / rate;
    track[start + i]! += loud * 0.22 * Math.exp(-t / 0.011) * Math.min(1, t / 0.002) * Math.sin(TURN * 170 * t);
  }
}
/** A drop of water: short, round, and a little higher at the end. */
function pop(track: Float32Array, rate: number): void {
  let angle = 0;
  for (let i = 0; i < track.length; i++) {
    const t = i / rate;
    angle += (TURN * (330 + 420 * Math.min(1, t / 0.055))) / rate;
    track[i]! += Math.exp(-t / 0.02) * Math.min(1, t / 0.004) * Math.sin(angle);
  }
}

/** Puts a sound in a small room. The two ears hear slightly different echoes. */
function room(dry: Float32Array, rate: number, wet: number): Channels {
  const walls = below(2900, rate); // they swallow the high notes first
  return [0, 1].map((ear) => {
    const out = new Float32Array(dry);
    for (const seconds of [0.0297, 0.0371, 0.0411, 0.0437]) {
      const size = Math.round((seconds + ear * 0.0009) * rate),
        loop = new Float32Array(size),
        keep = 10 ** ((-3 * seconds) / 0.75); // gone after three quarters of a second
      let soft = 0;
      for (let i = 0; i < dry.length; i++) {
        const heard = loop[i % size]!;
        soft += (heard - soft) * walls;
        loop[i % size] = dry[i]! + soft * keep;
        out[i]! += heard * wet * 0.25;
      }
    }
    return out;
  }) as Channels;
}

const BREATH = [
  { seconds: 1.3, pulses: 32, loud: 1, bright: 1 }, // out
  { seconds: 1.1, pulses: 29, loud: 0.72, bright: 1.35 }, // and in, a bit softer and higher
];
/** Two whole breaths of a purr. The end runs into the start, so it can go round and round. */
function purr(rate: number): Channels {
  const long = Math.round(BREATH.reduce((sum, { seconds }) => sum + seconds, 0) * 2 * rate),
    ears: Channels = [new Float32Array(long), new Float32Array(long)],
    roll = dice(7);
  let from = 0;
  for (let round = 0; round < 2; round++)
    for (const { seconds, pulses, loud, bright } of BREATH) {
      for (let n = 0; n < pulses; n++) {
        const part = (n + 0.5) / pulses,
          at = Math.round((from + ((n + (roll() - 0.5) * 0.16) / pulses) * seconds) * rate),
          swell = loud * (0.12 + 0.88 * Math.sin(Math.PI * part) ** 0.7) * (0.85 + roll() * 0.3),
          pitch = bright * (0.95 + roll() * 0.1);
        // each pulse is a soft knock that echoes in the chest and the throat
        for (const [hz, size, rings] of [
          [74, 0.6, 0.017],
          [148, 0.75, 0.013],
          [236, 0.55, 0.009],
          [395, 0.32, 0.006],
          [630, 0.13, 0.005], // phones play little below this
        ] as const)
          for (let i = 0; i < rate * rings * 6; i++) {
            const t = i / rate,
              value =
                swell *
                size *
                Math.exp(-t / rings) *
                Math.min(1, t / 0.0035) *
                Math.sin(TURN * hz * pitch * t + (hz === 74 ? 0 : 0.6));
            for (const ear of ears) ear[(((at + i) % long) + long) % long]! += value;
          }
      }
      from += seconds;
    }
  // and a breath of air over it
  ears.forEach((ear, side) => {
    const next = dice(11 + side),
      air = Float32Array.from({ length: long }, () => next() * 2 - 1);
    const some = below(420, rate);
    let low = 0,
      lower = 0;
    for (let i = -1000; i < long; i++) {
      low += (air[(i + long) % long]! - low) * some;
      lower += (low - lower) * some;
      if (i >= 0) ear[i]! += lower * 0.5 * (0.6 + 0.4 * Math.cos((i / long) * TURN * 2));
    }
  });
  return ears;
}

/** The notes all come from one scale, so any two sounds go together: when, how high, how loud. */
const TUNES: Record<'coin' | 'win' | 'miss', { long: number; notes: [number, number, number][] }> = {
  coin: {
    long: 1.5,
    notes: [
      [0, 783.99, 0.8],
      [0.085, 1174.66, 1],
    ],
  },
  win: {
    long: 2.2,
    notes: [
      [0, 523.25, 0.7],
      [0.09, 659.26, 0.75],
      [0.18, 783.99, 0.85],
      [0.29, 1046.5, 1],
      [0.29, 523.25, 0.4],
    ],
  },
  miss: {
    long: 1.5,
    notes: [
      [0, 392, 0.9],
      [0.17, 329.63, 1],
    ],
  },
};
/** How loud each one is at its loudest. */
const PEAK: Record<Sound, number> = { tap: 0.16, coin: 0.2, win: 0.24, miss: 0.2, purr: 0.42 };

export function make(sound: Sound): Channels {
  const rate = rateOf(sound);
  let ears: Channels;
  if (sound === 'purr') ears = purr(rate);
  else if (sound === 'tap') {
    const track = new Float32Array(Math.round(rate * 0.35));
    pop(track, rate);
    ears = room(track, rate, 0.18);
  } else {
    const { long, notes } = TUNES[sound],
      track = new Float32Array(Math.round(rate * long));
    for (const [at, hz, loud] of notes) pluck(track, rate, hz, at, loud);
    ears = room(track, rate, 0.34);
  }
  const loudest = Math.max(...ears.map((ear) => ear.reduce((most, value) => Math.max(most, Math.abs(value)), 0))),
    tail = sound === 'purr' ? 0 : Math.round(rate * 0.06);
  for (const ear of ears)
    for (let i = 0; i < ear.length; i++)
      ear[i]! *= (PEAK[sound] / loudest) * (tail ? Math.min(1, (ear.length - 1 - i) / tail) : 1);
  return ears;
}
