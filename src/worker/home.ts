/** One name per connection. With IPv6 a single home has billions of addresses, and they share their first half. */
export function home(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address;
  const [start = '', end] = address.toLowerCase().split('::'),
    first = start.split(':').filter(Boolean),
    last = end?.split(':').filter(Boolean) ?? [],
    zeros = end === undefined ? [] : Array<string>(Math.max(0, 8 - first.length - last.length)).fill('0');
  return [...first, ...zeros, ...last]
    .slice(0, 4)
    .map((part) => part.replace(/^0+(?=.)/, ''))
    .join(':');
}
