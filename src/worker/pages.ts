import { rupees } from '../shared/days';
import { shortName } from '../shared/names';
import { PAGES, tabTitle } from '../shared/pages';
import type { Product } from '../shared/types';
import { judge, WORDS } from '../shared/verdict';
import type { Ctx } from './env';
import { nearby } from './nearby';
import { isKey } from './products';

/** What a page says about itself when its link is shared. */
interface Card {
  tab: string;
  title: string;
  about: string;
  image?: string;
}
const put = (value: string) => ({
  element: (e: Element) => {
    e.setAttribute('content', value);
  },
});
const write = (value: string) => ({
  element: (e: Element) => {
    e.setInnerContent(value);
  },
});

/** Every page is the same file. The home page is drawn into it, so any other page has to start empty and with its own words. */
async function dress(c: Ctx, card: Card | null, status = 200): Promise<Response> {
  const file = await c.env.ASSETS.fetch(new URL('/', c.req.url)),
    url = `${c.env.ORIGIN}${c.req.path}`,
    out = new HTMLRewriter().on('#drawn', write(''));
  if (card)
    out
      .on('title', write(card.tab))
      .on('meta[name="description"]', put(card.about))
      .on('meta[property="og:title"]', put(card.title))
      .on('meta[property="og:description"]', put(card.about))
      .on('meta[property="og:url"]', put(url))
      .on('link[rel="canonical"]', {
        element: (e) => {
          e.setAttribute('href', url);
        },
      });
  if (card?.image)
    out
      .on('meta[property="og:image"]', put(card.image))
      .on('meta[name="twitter:card"]', put('summary'))
      .on('meta[property^="og:image:"]', {
        element: (e) => {
          e.remove();
        },
      });
  return packed(c, out.transform(new Response(file.body, { status, headers: file.headers })));
}
/** Our pages ask Cloudflare not to change them (see public/_headers), and then it doesn't compress them either. */
function packed(c: Ctx, page: Response): Response {
  const takes = c.req.raw.cf?.clientAcceptEncoding ?? c.req.header('accept-encoding') ?? '';
  if (!page.body || !/\bgzip\b/.test(String(takes))) return page;
  const headers = new Headers(page.headers);
  headers.set('content-encoding', 'gzip');
  headers.append('vary', 'accept-encoding');
  headers.delete('content-length');
  headers.delete('etag'); // it belongs to the file as it was
  return new Response(page.body.pipeThrough(new CompressionStream('gzip')), {
    status: page.status,
    headers,
    encodeBody: 'manual',
  });
}
/** The only page that is sent just as it was built. */
export const homePage = async (c: Ctx): Promise<Response> => packed(c, await c.env.ASSETS.fetch(c.req.raw));

async function cardOf(c: Ctx, key: string): Promise<Card | null> {
  const row = await c.env.DB.prepare('SELECT data FROM products WHERE key = ?').bind(key).first<{ data: string }>();
  if (!row) return null;
  const product = JSON.parse(row.data) as Product,
    name = shortName(product.name, 80),
    { answer, low, usual, days } = judge(product),
    lately = low && usual && days >= 30 ? ` Lowest in six months: ${rupees(low)}. Usually ${rupees(usual)}.` : '';
  return {
    tab: tabTitle(name),
    title: `${answer === 'unsure' ? 'Price of' : WORDS[answer]} ${name}`,
    about: `${rupees(product.price)} at ${product.shopName}${product.inStock ? '' : ', but sold out'}.${lately}`,
    ...(product.image && { image: product.image }),
  };
}
/** Gives a product page its own title and picture, so a shared link shows the product and not just the site. */
export async function productPage(c: Ctx): Promise<Response> {
  const key = c.req.param('key') ?? '';
  if (!isKey(key)) return dress(c, null, 404);
  const card = await nearby(
    c,
    `card ${key}`,
    600,
    () =>
      cardOf(c, key).catch((error: unknown) => {
        console.error('card', key, error);
        return null; // the page itself doesn't need the database
      }),
    (found) => !!found,
  );
  return dress(c, card);
}

/** Whatever isn't a file ends up here: our other pages, and addresses that don't exist. */
export async function anyPage(c: Ctx): Promise<Response> {
  const path = c.req.path;
  // A missing script must not be answered with a page. The browser would keep it under the script's name
  if (/\.\w+$/.test(path)) return c.text('Nothing here', 404, { 'cache-control': 'no-store' });
  if (!(path in PAGES)) return dress(c, null, 404);
  const page = PAGES[path as keyof typeof PAGES];
  return dress(c, page && { tab: tabTitle(page.title), title: page.title, about: page.about });
}

export async function sitemap(c: Ctx): Promise<Response> {
  const keys = await nearby(c, 'sitemap', 3600, async () => {
      const { results } = await c.env.DB.prepare('SELECT key FROM products ORDER BY checked_at DESC LIMIT 2000').all<{
        key: string;
      }>();
      return results.map((row) => row.key);
    }),
    all = ['/', '/deals', '/shops', '/play', '/about', ...keys.map((key) => `/p/${key}`)];
  return c.body(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.map((path) => `<url><loc>${c.env.ORIGIN}${path}</loc></url>`).join('\n')}\n</urlset>\n`,
    200,
    { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' },
  );
}
