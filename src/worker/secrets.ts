const encoder = new TextEncoder();

export const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** A random secret with 256 bits in it. */
export const secret = (): string => base64url(crypto.getRandomValues(new Uint8Array(32)));

export const digest = async (text: string): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

/** Eight letters a person can read out. No 0, 1, I, L, O or U, which are easy to mix up. */
export function spokenCode(): string {
  const letters = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  let code = '';
  while (code.length < 8)
    for (const byte of crypto.getRandomValues(new Uint8Array(16)))
      if (byte < 240 && code.length < 8) code += letters[byte % 30];
  return code;
}
