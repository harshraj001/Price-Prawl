import { extend, rupees, today, withReading } from '../shared/days';
import { shortName } from '../shared/names';
import { PAGES, tabTitle } from '../shared/pages';
import type { Answer, Product, Stretch } from '../shared/types';
import { ENOUGH_DAYS, isOld, judge, span, WORDS } from '../shared/verdict';
import type { Ctx } from './env';
import { nearby } from './nearby';
import { isKey } from './products';

/** What a page says about itself when its link is shared. */
interface Card {
  tab: string;
  title: string;
  about: string;
  /** Decides the picture. Without one, it's the picture of the site. */
  answer?: Answer;
}
/** What public/art/share-*.jpg show, for people who can't see them. `npm run pictures -- share` draws them. */
const SHOWS: Record<Answer, string> = {
  buy: 'Buy it. A happy calico cat with a fish in its mouth sits on the roofs of a street',
  wait: 'Wait. A calico cat sleeps on the roofs of a street at sunset',
  else: 'Not here. A calico cat sits on the roofs of a street and looks away',
  unsure: "Can't say yet. A calico cat sits on the roofs of a street and tilts its head",
};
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

/** Every page is the same file. The home page is drawn into it, and any other page only wants the header of that, and its own words. */
async function dress(c: Ctx, card: Card | null, status = 200): Promise<Response> {
  const file = await c.env.ASSETS.fetch(new URL('/', c.req.url)),
    url = `${c.env.ORIGIN}${c.req.path}`,
    tab = /^\/(p|find)\b/.test(c.req.path) ? '/' : c.req.path,
    out = new HTMLRewriter()
      .on('#drawn main', {
        element: (e) => {
          e.removeAttribute('aria-label').setInnerContent('<div class="field blank"></div>', { html: true });
        },
      })
      .on('#drawn footer', {
        element: (e) => {
          e.remove();
        },
      })
      .on('#drawn nav a', {
        element: (e) => {
          if (e.getAttribute('href') === tab) e.setAttribute('aria-current', 'page');
          else e.removeAttribute('aria-current');
        },
      });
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
  if (card?.answer)
    out
      .on('meta[property="og:image"]', put(`${c.env.ORIGIN}/art/share-${card.answer}.jpg`))
      .on('meta[property="og:image:alt"]', put(SHOWS[card.answer]));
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

/** Works from our own copy, so it's quick, and nobody asks the shop just because a link was shared. */
async function cardOf(c: Ctx, key: string): Promise<Card | null> {
  const [rows, prices] = await c.env.DB.batch<{ data: string } | { day: number; price: number }>([
      c.env.DB.prepare('SELECT data FROM products WHERE key = ?').bind(key),
      c.env.DB.prepare('SELECT day, price FROM prices WHERE key = ? AND day > ? ORDER BY day').bind(key, today() - 400),
    ]),
    row = rows!.results[0] as { data: string } | undefined;
  if (!row) return null;
  const product = JSON.parse(row.data) as Product,
    own = (prices!.results as { day: number; price: number }[]).map(({ day, price }): Stretch => [day, day, price]),
    // The same record as getProduct has, or the link would say something else than the page
    past = product.source === 'shop' ? extend([], own) : product.history,
    last = past.at(-1)?.[1] ?? null,
    history = isOld(last, today()) ? past : withReading(past, product.price, today(product.checkedAt)),
    { answer, low, usual, days, best } = judge({ ...product, history }, today(), last),
    name = shortName(product.name, 80),
    more =
      answer === 'else' && best
        ? ` ${best.shop} sells it new for ${rupees(best.price)}.`
        : low && usual && days >= ENOUGH_DAYS
          ? ` Lowest in ${span(days)}: ${rupees(low)}. Usually ${rupees(usual)}.`
          : '';
  return {
    tab: tabTitle(name),
    title: `${answer === 'unsure' ? 'Price of' : WORDS[answer]} ${name}`,
    about: `${rupees(product.price)} at ${product.shopName}${product.inStock ? '' : ', but sold out'}.${more}`,
    answer,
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
  const bare = path.slice(0, -1);
  if (path.endsWith('/') && (bare in PAGES || (bare.startsWith('/p/') && isKey(bare.slice(3)))))
    return c.redirect(bare + new URL(c.req.url).search, 301);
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
