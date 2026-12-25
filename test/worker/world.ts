import { today } from '../../src/shared/days';
import type { Stretch } from '../../src/shared/types';

/** The outside world, as far as the tests are concerned. Any address not listed here fails. */
const pages = new Map<string, () => Response>();
export const asked: string[] = [];

export function clearWorld(): void {
  pages.clear();
  asked.length = 0;
}
export const publish = (url: string, reply: () => Response): void => void pages.set(url, reply);

export const answer = async (input: RequestInfo | URL): Promise<Response> => {
  const url = input instanceof Request ? input.url : String(input);
  asked.push(url);
  const page = pages.get(url);
  if (!page) return new Response('nothing here', { status: 404 });
  return page();
};

const date = (day: number): string => new Date(day * 86_400_000).toISOString().slice(0, 10);

interface Listing {
  name: string;
  price: number;
  history?: Stretch[];
  offers?: object[];
  pid?: string;
  inStock?: number;
}
/** Writes a page the way the price source does: data passed into a function call inside a script. */
export function listing(
  key: string,
  { name, price, history, offers = [], pid = 'B0TESTTEST', inStock = 1 }: Listing,
): void {
  const now = today();
  const stretches = history ?? [[now - 99, now, price]];
  const data = {
    productData: {
      name,
      cur_price: price,
      image: 'https://images.example/p.jpg',
      link: 'https://www.amazon.in/dp/X',
      pid,
      inStock,
    },
    predictedData: { history: stretches.map(([from, to, cost]) => ({ from: date(from), to: date(to), price: cost })) },
    dealsData: { dealsList: offers },
    saleInfoConfig: {},
    coupons: [],
  };
  // Names without quotes, and a repeated value passed in by letter, exactly as SvelteKit writes them
  const literal = JSON.stringify(data)
    .replace(/"(\w+)":/g, '$1:')
    .replace(/inStock:\d/, 'inStock:a');
  const script = `kit.start(app, element, {\ndata: [{type:"data",data:{country:"IN"},uses:{}},(function(a){return {type:"data",data:${literal},uses:{}}}(${inStock}))]});`;
  publish(
    `https://history.test/x-price-in-india-${key}`,
    () => new Response(`<html><script>${script}</script></html>`),
  );
}

/** The price source's answer to a search in one shop. */
export function results(words: string, pos: number, items: object[]): void {
  const literal = JSON.stringify({ SearchProductsList: items }).replace(/"(\w+)":/g, '$1:');
  publish(
    `https://history.test/search?product=${encodeURIComponent(words)}&pos=${pos}`,
    () =>
      new Response(
        `<html><script>kit.start(app, element, {\ndata: [{type:"data",data:${literal},uses:{}}]});</script></html>`,
      ),
  );
}

let visitors = 0;
/** A browser that remembers its cookie, like a real one. Each has its own address, so they don't share a speed limit. */
export class Visitor {
  cookie = '';
  private readonly address = `10.0.0.${++visitors}`;
  constructor(private readonly send: (url: string, init?: RequestInit) => Promise<Response>) {}

  async ask<T = Record<string, never>>(
    path: string,
    { method = 'GET', body, headers = {} }: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<{ status: number; data: T }> {
    const response = await this.send(`https://prawl.test/api${path}`, {
      method,
      headers: {
        'cf-connecting-ip': this.address,
        ...(this.cookie && { cookie: this.cookie }),
        ...(method !== 'GET' && { 'content-type': 'application/json', origin: 'https://prawl.test' }),
        ...headers,
      },
      ...(method !== 'GET' && { body: JSON.stringify(body ?? {}) }),
    });
    const set = response.headers.get('set-cookie');
    if (set) this.cookie = /max-age=0/i.test(set) ? '' : set.split(';')[0]!;
    return { status: response.status, data: (await response.json()) as T };
  }
}
