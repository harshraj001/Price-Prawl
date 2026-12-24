import type { Context } from 'hono';
import { rupees } from '../shared/days';
import type { Product } from '../shared/types';
import { judge, WORDS } from '../shared/verdict';
import type { App } from './env';

type C = Context<App>;
/** Gives a product page its own title and picture, so a shared link shows the product and not just the site. */
export async function productPage(c: C): Promise<Response> {
  const page = await c.env.ASSETS.fetch(new URL('/', c.req.url)),
    key = c.req.param('key') ?? '',
    row = await c.env.DB.prepare('SELECT data FROM products WHERE key = ?').bind(key).first<{ data: string }>();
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
  if (!row) return out.transform(page);
  const product = JSON.parse(row.data) as Product,
    verdict = judge(product),
    title = `${verdict.answer === 'unsure' ? 'Price of' : WORDS[verdict.answer]} ${product.name}`.slice(0, 110),
    about = `${rupees(product.price)} at ${product.shopName}.${verdict.low && verdict.days >= 30 ? ` Lowest in six months: ${rupees(verdict.low)}. Usually ${rupees(verdict.usual!)}.` : ''}`,
    url = `${c.env.ORIGIN}/p/${key}`;
  const set = (value: string) => ({
    element: (e: Element) => {
      e.setAttribute('content', value);
    },
  });
  out
    .on('title', {
      element: (e) => {
        e.setInnerContent(`${product.name.slice(0, 80)} | Price-Prawl`);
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
  if (product.image)
    out
      .on('meta[property="og:image"]', set(product.image))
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
