import { linkIn, ownKey } from '../../shared/links';
import { shopForHost } from '../../shared/shops';

/** Also true for an address that is no use to us, because the server says why. */
export const hasLink = (text: string): boolean => /https?:\/\/\S/i.test(text) || !!linkIn(text);
/** The shop's name, when we know it from the address alone. */
export const shopIn = (text: string): string | null => shopForHost(linkIn(text)?.hostname ?? '')?.name ?? null;
/** The product's key, when the link is to this very site. */
export const keyIn = (text: string): string | null => {
  const url = linkIn(text);
  return url && ownKey(url, location.hostname);
};
