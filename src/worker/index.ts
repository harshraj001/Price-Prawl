import { Hono } from 'hono';
import { api } from './api';
import { type App, type Bindings, Oops } from './env';
import { hunt } from './deals';
import { anyPage, homePage, productPage, sitemap } from './pages';
import { goRound } from './round';

const app = new Hono<App>();
/**
 * Nothing is answered over plain http, where the cookie that opens a list would be lost. Only Cloudflare knows how the visitor came:
 * on a developer's machine this header is missing, and the address can still look like the live one.
 */
app.use(async (c, next) => {
  if (!c.req.header('cf-visitor')?.includes('"http"')) return next();
  const url = new URL(c.req.url);
  url.protocol = 'https:';
  return c.redirect(url.href, 301);
});
app.route('/api', api);
app.all('/api/*', () => {
  throw new Oops(404, { code: 'not-found', error: "There's nothing at that address." });
});
app.get('/', homePage);
app.get('/p/:key/:name?', productPage);
app.get('/sitemap.xml', sitemap);
app.get('/robots.txt', (c) =>
  c.text(`User-agent: *\nDisallow: /api/\nDisallow: /list\n\nSitemap: ${c.env.ORIGIN}/sitemap.xml\n`),
);
app.get('*', anyPage);

app.onError((error, c) => {
  c.header('cache-control', 'no-store'); // whatever the page was meant to be kept for, an error isn't
  if (error instanceof Oops)
    return c.json(error.body, error.status, error.status === 429 ? { 'retry-after': '60' } : {});
  console.error(c.req.method, new URL(c.req.url).pathname, error);
  return c.json(
    { code: 'broken', error: "Something broke on our side. Try again, and if it keeps happening, it's not you." },
    500,
  );
});

export default {
  fetch: app.fetch,
  scheduled: (event, env, ctx) => {
    const minute = Math.floor(event.scheduledTime / 60_000);
    ctx.waitUntil(event.cron === '* * * * *' ? hunt(env, minute) : goRound(env, minute));
  },
} satisfies ExportedHandler<Bindings>;
