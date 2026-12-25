import { describe, expect, it } from 'vitest';
import type { Stretch } from '../../src/shared/types';
import { heights, sketch } from '../../src/shared/trend';

const now = 20_000,
  back = (from: number, to: number, price: number): Stretch => [now - from, now - to, price];

describe('the small line on a card', () => {
  it('has a letter for every five days, and ends at today', () => {
    const trend = sketch([back(179, 1, 2000), back(0, 0, 1000)], now);
    expect(trend).toHaveLength(36);
    expect(trend).toBe('z'.repeat(35) + '0');
  });
  it('does not turn one cheap day into a cheap week', () => {
    // On sale every sixth day or so. Drawing the lowest of each five days would show it as nearly always cheap
    const days = Array.from({ length: 180 }, (_, i): Stretch => back(179 - i, 179 - i, i % 6 === 0 ? 1000 : 2000));
    expect(sketch(days, now).replaceAll('z', '').length).toBeLessThanOrEqual(1);
  });
  it('leaves room where nobody looked', () => {
    const trend = sketch([back(179, 100, 2000), back(20, 0, 1000)], now);
    expect(trend).toContain('.');
    expect(heights(trend).filter((height) => height === null)).toHaveLength(trend.split('.').length - 1);
  });
  it('survives a price that never moved', () => {
    expect(heights(sketch([back(179, 0, 500)], now)).every((height) => height === 0)).toBe(true);
  });
});
