import { expect, it } from 'vitest';
import page from '../../index.html?raw';
import headers from '../../public/_headers?raw';

it('allows the one script written into the page, and no other', async () => {
  const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
  expect(inline).toHaveLength(1);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(inline[0]));
  expect(headers).toContain(`script-src 'self' 'sha256-${btoa(String.fromCharCode(...new Uint8Array(hash)))}'`);
});
