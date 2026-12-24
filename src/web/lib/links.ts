import { shopForHost } from '../../shared/shops';
const LINK = /https?:\/\/[^\s]+|(?:^|\s)(?:[a-z0-9-]+\.)+(?:com|in|co|to|it|net|store|shop|club|online|asia)\/[^\s]+/i;
export const hasLink = (text: string): boolean => LINK.test(text);
/** The shop's name, when we know it from the address alone. */
export function shopIn(text: string): string | null {
  const found = LINK.exec(text)?.[0].trim();
  if (!found) return null;
  try {
    return shopForHost(new URL(/^https?:/i.test(found) ? found : `https://${found}`).hostname)?.name ?? null;
  } catch {
    return null;
  }
}
