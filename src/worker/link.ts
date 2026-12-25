/** Query parameters that pick a colour, size or pack, and so matter. Everything else is tracking. */
const KEEP = ['pid', 'variant', 'skuId', 'v1', 'sku', 'id', 'navKey', 'modelCode', 'swatch'];

/** One spelling per product page, so tracking codes don't make a new product. */
export function plainLink(url: URL): string {
  const kept = KEEP.flatMap((name) => (url.searchParams.get(name) ? [`${name}=${url.searchParams.get(name)}`] : []));
  return `${url.hostname.toLowerCase().replace(/^(www|m)\./, '')}${url.pathname.replace(/\/+$/, '')}${kept.length ? `?${kept.join('&')}` : ''}`;
}
