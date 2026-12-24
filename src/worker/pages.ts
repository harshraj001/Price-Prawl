import type { Context } from 'hono';
import { rupees } from '../shared/days';
import { shortName } from '../shared/names';
import type { Product } from '../shared/types';
import { judge, WORDS } from '../shared/verdict';
import type { App } from './env';
import { nearby } from './nearby';

type C = Context<App>;
interface Card {
  name: string;
  title: string;
  about: string;
  image: string;
}
async function cardOf(c: C, key: string): Promise<Card | null> {
  const row = await c.env.DB.prepare('SELECT data FROM products WHERE key = ?').bind(key).first<{ data: string }>();
  if (!row) return null;
  const product = JSON.parse(row.data) as Product,
    name = shortName(product.name, 80),
    { answer, low, usual, days } = judge(product),
    lately = low && usual && days >= 30 ? ` Lowest in six months: ${rupees(low)}. Usually ${rupees(usual)}.` : '';
  return {
    name,
    title: `${answer === 'unsure' ? 'Price of' : WORDS[answer]} ${name}`,
    about: `${rupees(product.price)} at ${product.shopName}.${lately}`,
    image: product.image,
  };
}
/** Gives a product page its own title and picture, so a shared link shows the product and not just the site. */
export async function productPage(c: C): Promise<Response> {
  const key = c.req.param('key') ?? '',
    [page, card] = await Promise.all([
      c.env.ASSETS.fetch(new URL('/', c.req.url)),
      nearby(
        c,
        `card ${key}`,
        600,
        () => cardOf(c, key),
        (found) => !!found,
      ),
    ]);
  // The home page is drawn into the file for a quick start. A product page starts empty, and asks for its prices at once
  const out = new HTMLRewriter()
    .on('#root', {
      element: (e) => {
        e.setInnerContent('');
      },
    })
    .on('head', {
      element: (e) => {
        if (/^[\w-]+$/.test(key))
          e.append(`<link rel="preload" href="/api/products/${key}" as="fetch" crossorigin="anonymous">`, {
            html: true,
          });
      },
    });
  if (!card) return out.transform(page);
  const { name, title, about, image } = card,
    url = `${c.env.ORIGIN}/p/${key}`;
  const set = (value: string) => ({
    element: (e: Element) => {
      e.setAttribute('content', value);
    },
  });
  out
    .on('title', {
      element: (e) => {
        e.setInnerContent(`${name} | Price-Prawl`);
      },
    })
    .on('meta[name="description"]', set(about))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(about))
    .on('meta[property="og:url"]', set(url))
    .on('link[rel="canonical"]', {
      element: (e) => {
        e.setAttribute('href', url);
      },
    });
  if (image)
    out
      .on('meta[property="og:image"]', set(image))
      .on('meta[name="twitter:card"]', set('summary'))
      .on('meta[property^="og:image:"]', {
        element: (e) => {
          e.remove();
        },
      });
  return out.transform(page);
}
export async function sitemap(c: C): Promise<Response> {
  const { results } = await c.env.DB.prepare('SELECT key FROM products ORDER BY checked_at DESC LIMIT 2000').all<{
      key: string;
    }>(),
    all = ['/', '/deals', '/shops', '/play', '/about', ...results.map((row) => `/p/${row.key}`)];
  return c.body(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.map((path) => `<url><loc>${c.env.ORIGIN}${path}</loc></url>`).join('\n')}\n</urlset>\n`,
    200,
    { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' },
  );
}
