import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { listing, Visitor } from './world';

const open = async (path: string) => {
  const response = await SELF.fetch(`https://prawl.test${path}`);
  return { status: response.status, headers: response.headers, html: await response.text() };
};

describe('every page', () => {
  it('is packed by us, because Cloudflare is asked to leave it alone', async () => {
    for (const path of ['/', '/deals', '/p/63-2003']) {
      const ask = (encoding: string) =>
          SELF.fetch(`https://prawl.test${path}`, { headers: { 'accept-encoding': encoding } }),
        plain = await ask('identity'),
        small = await ask('gzip, br');
      expect(plain.headers.get('cache-control')).toContain('no-transform');
      expect(plain.headers.get('content-encoding')).toBeNull();
      expect(small.headers.get('content-encoding')).toBe('gzip');
      expect(await small.text()).toBe(await plain.text());
    }
  });
});

describe('a shared product link', () => {
  it('has a title people can read', async () => {
    listing('63-2003', { name: 'Test Kettle 1.5 L, Steel, Fast Boil, Auto Shut Off, Two Year Warranty', price: 900 });
    await new Visitor((url, init) => SELF.fetch(url, init)).ask('/products/63-2003');
    const { html } = await open('/p/63-2003');
    expect(html).toContain('<title>Test Kettle 1.5 L | Price-Prawl</title>');
    expect(html).toContain('content="Buy it. Test Kettle 1.5 L"');
    expect(html).toContain('₹900 at Amazon.');
  });
  it('still opens when the product is new to us', async () => {
    const { status, html } = await open('/p/63-9999');
    expect(status).toBe(200);
    expect(html).toContain('<template id="drawn"></template>'); // the page asks for the product itself
  });
  it("can't smuggle anything into the page", async () => {
    const { status, html } = await open('/p/63-1"><b>x');
    expect(status).toBe(404);
    expect(html).not.toContain('<b>x');
  });
});

describe('the other pages', () => {
  it('have their own words and start empty', async () => {
    const { status, html } = await open('/deals');
    expect(status).toBe(200);
    expect(html).toContain('<title>Cheaper than usual today | Price-Prawl</title>');
    expect(html).toContain('<template id="drawn"></template>');
  });
  it('say so when there is nothing', async () => {
    const { status, html } = await open('/nonsense');
    expect(status).toBe(404);
    expect(html).toContain('<template id="drawn"></template>');
  });
  it('never answer a missing script with a page', async () => {
    const { status, headers } = await open('/assets/index-gone.js');
    expect(status).toBe(404);
    expect(headers.get('content-type')).toContain('text/plain');
    expect(headers.get('cache-control')).toBe('no-store');
  });
});
