import { expect, it } from 'vitest';
import page from '../../index.html?raw';
import headers from '../../public/_headers?raw';

it('allows the scripts written into the page, and no others', async () => {
  const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
  const hashes = await Promise.all(
    inline.map(async (script) => {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script));
      return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(hash)))}'`;
    }),
  );
  expect(headers).toContain(`script-src 'self' ${hashes.join(' ')};`);
});
