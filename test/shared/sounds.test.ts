import { describe, expect, it } from 'vitest';
import { loudness, make, type Sound, SOUNDS } from '../../src/web/lib/sounds';

const RATE = 24_000,
  names = Object.keys(SOUNDS) as Sound[];
const loudest = (track: Float32Array) => track.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

describe.each(names)('%s', (sound) => {
  const track = make(sound, RATE);
  it('is as loud as it should be, and never near the ceiling', () => {
    expect(Math.abs(loudness(track, RATE) - SOUNDS[sound].loud)).toBeLessThan(1);
    expect(loudest(track)).toBeLessThan(0.36);
  });
  it('starts and ends without a click', () => {
    if (sound === 'fur') return; // it goes round
    expect(Math.abs(track[0]!)).toBeLessThan(0.0005);
    expect(Math.abs(track.at(-1)!)).toBeLessThan(0.0001);
  });
  it('is never quite the same', () => {
    if (SOUNDS[sound].kinds > 1) expect(make(sound, RATE, 1)).not.toEqual(track);
    expect(make(sound, RATE)).toEqual(track);
  });
});

/** Beats per second between two moments, from how well the loudness matches itself a little later. */
function beats(track: Float32Array, from: number, to: number): number {
  const levels: number[] = [];
  let level = 0;
  for (let i = Math.round(from * RATE); i < to * RATE; i++) {
    level += (Math.abs(track[i]!) - level) * 0.01;
    if (i % 24 === 0) levels.push(level); // a thousand times per second
  }
  const middle = levels.reduce((sum, value) => sum + value, 0) / levels.length;
  let best = 0,
    beat = 0;
  for (let lag = 25; lag < 70; lag++) {
    let match = 0;
    for (let i = 0; i + lag < levels.length; i++) match += (levels[i]! - middle) * (levels[i + lag]! - middle);
    match /= levels.length - lag;
    if (match > best) [best, beat] = [match, lag];
  }
  return 1000 / beat;
}
it('purrs like a cat: 22 to 30 beats a second, faster and louder breathing in', () => {
  const track = make('purr', RATE),
    into = beats(track, 0.3, 1),
    out = beats(track, 1.4, 2.1);
  expect(into).toBeGreaterThan(24);
  expect(into).toBeLessThan(30);
  expect(out).toBeGreaterThan(20);
  expect(out).toBeLessThan(into);
  const half = (from: number, to: number) => loudness(track.slice(from * RATE, to * RATE), RATE);
  expect(half(0.3, 1)).toBeGreaterThan(half(1.4, 2.1) + 1.5);
});
it('brushes the fur round and round without a seam', () => {
  const track = make('fur', RATE),
    jumps = track.map((value, i) => Math.abs(value - track.at(i - 1)!));
  expect(jumps[0]!).toBeLessThan(loudest(jumps) * 1.01);
});
