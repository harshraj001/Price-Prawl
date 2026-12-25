import { describe, expect, it } from 'vitest';
import { shopUrl } from '../../src/worker/sources/history';

// In tests the source is history.test, so it signs with "history"
describe('links to other shops', () => {
  it.each([
    ['https://www.myntra.com/history/a/products/36551544/buy', 'https://www.myntra.com/item/a/products/36551544/buy'],
    ['http://in.jbl.com/History/FLIP6~FLIP6.html?c=red', 'https://in.jbl.com/item/FLIP6~FLIP6.html?c=red'],
  ])('lose the signature: %s', (from, to) => expect(shopUrl(from)).toBe(to));
  it.each([
    'https://www.myntra.com/Speakers/JBL/JBL-Black-Flip-6/18200002/buy',
    'https://www.amazon.in/history-of-india/dp/B0TESTTEST?tag=history',
    'https://www.croma.com/p/1234',
  ])('are otherwise left alone: %s', (link) => expect(shopUrl(link)).toBe(link));
  it('are nothing when they are no link', () => {
    expect(shopUrl('javascript:alert(1)')).toBe('');
    expect(shopUrl(undefined)).toBe('');
  });
});
