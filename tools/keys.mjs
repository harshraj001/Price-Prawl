// Prints what .dev.vars needs: the address of the local site, a new pair of keys for browser notifications, and a place for
// the address that old prices are read from.
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const raw = Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url'),
  { d } = await crypto.subtle.exportKey('jwk', privateKey);
console.log(`ORIGIN="http://localhost:5173"\nVAPID_PUBLIC="${raw}"\nVAPID_PRIVATE="${d}"\nHISTORY_URL=""`);
