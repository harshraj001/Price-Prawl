import { describe, expect, it } from 'vitest';
import { make } from '../../src/web/lib/sounds';

const loudest = (track: Float32Array) => track.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
const jump = (track: Float32Array) =>
  track.reduce((most, value, i) => Math.max(most, i ? Math.abs(value - track[i - 1]!) : 0), 0);

describe.each(['tap', 'coin', 'win', 'miss'] as const)('the %s', (sound) => {
  const [left, right] = make(sound);
  it('is quiet enough, and the same for both ears', () => {
    expect(loudest(left)).toBeLessThan(0.26);
    expect(loudest(right)).toBeGreaterThan(loudest(left) * 0.85);
  });
  it('starts and ends without a click', () => {
    expect(Math.abs(left[0]!)).toBeLessThan(0.001);
    expect(Math.abs(left.at(-1)!)).toBeLessThan(0.0001);
    expect(jump(left)).toBeLessThan(0.08);
  });
});
it('purrs round and round without a seam', () => {
  const [left] = make('purr');
  expect(Math.abs(left[0]! - left.at(-1)!)).toBeLessThan(jump(left) * 1.01);
  expect(loudest(left)).toBeCloseTo(0.42, 1);
});
