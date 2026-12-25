/** How the big shops write a picture's size into its address. */
const SIZES: [host: RegExp, size: (url: string, px: number) => string][] = [
  // .../images/I/71abc._AC_SX679_.jpg, or without the middle part for the original
  [
    /(^|\.)(media-amazon|ssl-images-amazon)\.com$/,
    (url, px) => url.replace(/(\/I\/[^/.]+)(\.[^/]*)?(\.\w+)(\?[^/]*)?$/, `$1._SL${px}_$3`),
  ],
  // .../image/832/832/... It fits the picture into that box without stretching it
  [/^rukminim\d\.flixcart\.com$/, (url, px) => url.replace(/\/image\/\d+\/\d+\//, `/image/${px}/${px}/`)],
  [
    /^assets\.myntassets\.com$/,
    (url, px) => url.replace(/\/h_\d+,q_\d+,w_\d+\//, `/h_${Math.round((px * 4) / 3)},q_80,w_${px}/`),
  ],
  // Their picture server makes the size that's asked for
  [
    /^www\.titan\.co\.in$/,
    (url, px) => url.replace(/(\.in)(\/on\/demandware\.static\/[^?]+)$/, `$1/dw/image/v2/BKDD_PRD$2?sw=${px}&sh=${px}`),
  ],
  [/(^|\.)jiomartjcp\.com$/, (url, px) => url.replace(/\bt\.resize\(w:\d+\)/, `t.resize(w:${px})`)],
  [
    /^cdn\.shopify\.com$/,
    (url, px) => {
      const sized = new URL(url);
      sized.searchParams.set('width', String(px));
      return sized.href;
    },
  ],
];

/** The same picture, about as wide as it will be shown. A photo from a shop is often ten times bigger than its card. */
export function sized(url: string, px: number): string {
  try {
    const { host } = new URL(url);
    return SIZES.find(([shop]) => shop.test(host))?.[1](url, px) ?? url;
  } catch {
    return url;
  }
}
