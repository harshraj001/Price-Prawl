import { expect, it } from 'vitest';
import { home } from '../../src/worker/home';

it.each([
  ['203.0.113.7', '203.0.113.7'],
  ['2405:201:c00:1a2b:1:2:3:4', '2405:201:c00:1a2b'],
  ['2405:0201:0C00:1a2b::9', '2405:201:c00:1a2b'],
  ['2405:201::9', '2405:201:0:0'],
  ['::1', '0:0:0:0'],
  ['::ffff:203.0.113.7', '::ffff:203.0.113.7'],
])('%s belongs to %s', (address, name) => expect(home(address)).toBe(name));
