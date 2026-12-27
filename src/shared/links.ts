import { shopForHost } from './shops';

const WEB = /https?:\/\/[^\s<>"'`]+/i,
  /** Without https, but with something after the slash. */
  SHORT = /(?:^|\s)((?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"'`]+)/i,
  /** Only the front page: "amazon.in", "www.flipkart.com". */
  FRONT = /^\s*((?:[a-z0-9-]+\.)+[a-z]{2,})(\/?)\s*$/i;

/** Whether an address is that of a website, and not of a machine by its number or of something nearby, such as localhost. */
export const isSite = ({ hostname, username }: URL): boolean =>
  /[^.]\.[^.]/.test(hostname) && !username && !/^[\d.]+$/.test(hostname);

/** Finds the first web address in whatever was pasted, including a whole shared message. */
export function linkIn(text: string): URL | null {
  const match = WEB.exec(text)?.[0] ?? SHORT.exec(text)?.[1] ?? frontPage(text);
  if (!match) return null;
  try {
    const url = new URL(/^https?:/i.test(match) ? match.replace(/[),.;!?\]]+$/, '') : `https://${match}`);
    url.protocol = 'https:';
    url.hash = '';
    return isSite(url) ? url : null;
  } catch {
    return null;
  }
}
/** A name can have a dot in it too, so this needs one more sign that it's an address. */
function frontPage(text: string): string | null {
  const [, host = '', slash] = FRONT.exec(text) ?? [];
  return host && (slash || /^www\./i.test(host) || shopForHost(host)) ? host : null;
}

/** The product's key, when someone pastes a link to a page of ours. */
export const ownKey = (url: URL, home: string): string | null =>
  (url.hostname === home && /^\/p\/([a-z0-9-]+)\/?$/.exec(url.pathname)?.[1]) || null;
