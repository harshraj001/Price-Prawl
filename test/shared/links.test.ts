import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linkIn, ownKey } from '../../src/shared/links';

describe('telling an address from a name', () => {
  it.each([
    ['amazon.in', 'amazon.in'],
    [' www.flipkart.com ', 'www.flipkart.com'],
    ['www.never-heard.example', 'www.never-heard.example'],
    ['never-heard.example/', 'never-heard.example'],
    ['example.org/thing/some-nice-lamp', 'example.org'],
  ])('"%s" is one', (text, host) => expect(linkIn(text)?.hostname).toBe(host));
  it.each(['iphone 15', 'Dr.Martens', 'amazon.in gift card', 'node.js', '1.5 ton ac', 'usb 3.0/2.0 hub'])(
    '"%s" is not',
    (text) => expect(linkIn(text)).toBeNull(),
  );
});

it('knows a link to a product page of ours', () => {
  const key = (link: string) => ownKey(new URL(link), 'prawl.test');
  expect(key('https://prawl.test/p/63-82304931?from=x')).toBe('63-82304931');
  expect(key('https://prawl.test/p/boat-3f9a0c1b2d4e/')).toBe('boat-3f9a0c1b2d4e');
  expect(key('https://prawl.test/deals')).toBeNull();
  expect(key('https://elsewhere.test/p/63-82304931')).toBeNull();
});

describe('an answer that says no', () => {
  beforeEach(() => {
    vi.resetModules();
    const listen = { addEventListener: () => {} };
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('matchMedia', () => ({ matches: false, ...listen }));
    vi.stubGlobal('localStorage', { getItem: () => '{"name":"Mochi"}' });
    vi.stubGlobal('document', { documentElement: { dataset: {}, classList: { toggle: () => {} } } });
    vi.stubGlobal('addEventListener', () => {});
    vi.stubGlobal('innerWidth', 390);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is asked again only when that could help', async () => {
    const { ApiError, askAgain } = await import('../../src/web/lib/api');
    expect(askAgain(0, new ApiError(500, { code: 'broken', error: '' }))).toBe(true);
    expect(askAgain(0, new Error('no connection'))).toBe(true);
    expect(askAgain(2, new Error('no connection'))).toBe(false);
    expect(askAgain(0, new ApiError(503, { code: 'busy', error: '' }))).toBe(false);
    expect(askAgain(0, new ApiError(404, { code: 'not-found', error: '' }))).toBe(false);
  });
  it("comes in the visitor's own cat's name", async () => {
    const { ApiError, headline, problemOf } = await import('../../src/web/lib/api');
    const problem = problemOf(new ApiError(404, { code: 'unknown-shop', error: "Prawl doesn't know that shop yet." }));
    expect(problem.error).toBe("Mochi doesn't know that shop yet.");
    expect(problemOf(new ApiError(404, { code: 'broken', error: 'PricePrawl is new.' })).error).toBe(
      'PricePrawl is new.',
    );
    expect(headline(problem, 'Mochi')).toBe('Mochi knocked something over');
    expect(headline({ code: 'busy', error: '' }, 'Mochi')).not.toContain('Mochi');
  });
});
