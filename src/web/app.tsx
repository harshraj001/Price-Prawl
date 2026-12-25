import {
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
  lazyRouteComponent,
  useSearch,
} from '@tanstack/react-router';
import { client, dealsQuery, productQuery, searchQuery } from './lib/api';
import { Broken } from './pages/Broken';
import { Deals } from './pages/Deals';
import { Find } from './pages/Find';
import { Home } from './pages/Home';
import { Missing } from './pages/Missing';
import { Product } from './pages/Product';
import { Shell } from './ui/Shell';

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, 2000) : '';
/** What the deals page keeps in its address, so Back finds it as it was, and a link shows someone else the same. */
const DEAL_WORDS = ['at', 'kind', 'shop', 'low', 'by'] as const;
export type Filters = Partial<Record<(typeof DEAL_WORDS)[number], string>> & { under?: number };

const root = createRootRoute({ component: Shell, notFoundComponent: Missing });
const routes = [
  createRoute({
    getParentRoute: () => root,
    path: '/',
    validateSearch: (search: Record<string, unknown>): { q?: string } => (search['q'] ? { q: text(search['q']) } : {}),
    component: function Start() {
      const { q } = useSearch({ strict: false }) as { q?: string };
      return <Home key={q ?? ''} {...(q && { start: q })} />;
    },
  }),
  // Where Android's Share menu arrives. Apps put the link in different places, so all of them are read
  createRoute({
    getParentRoute: () => root,
    path: '/share',
    validateSearch: (search: Record<string, unknown>) => ({
      all: [search['url'], search['text'], search['title']].map(text).filter(Boolean).join(' '),
    }),
    component: function Shared() {
      const { all } = useSearch({ strict: false }) as { all: string };
      return <Home start={all} />;
    },
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/p/$key',
    loader: ({ params }) => {
      void client.prefetchQuery(productQuery(params.key));
    },
    component: Product,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/find',
    validateSearch: (search: Record<string, unknown>): { q: string; shop?: string; all?: true } => ({
      q: text(search['q']),
      ...(search['shop'] ? { shop: text(search['shop']) } : {}),
      ...(search['all'] ? { all: true } : {}),
    }),
    loaderDeps: ({ search: { q } }) => ({ q }),
    loader: ({ deps }) => {
      if (deps.q.length > 1) void client.prefetchQuery(searchQuery(deps.q));
    },
    component: Find,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/deals',
    validateSearch: (search: Record<string, unknown>): Filters => ({
      ...Object.fromEntries(DEAL_WORDS.flatMap((name) => (search[name] ? [[name, text(search[name])]] : []))),
      ...(Number(search['under']) > 0 && { under: Number(search['under']) }),
    }),
    loader: () => {
      void client.prefetchQuery(dealsQuery);
    },
    component: Deals,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/list',
    component: lazyRouteComponent(() => import('./pages/List'), 'List'),
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/shops',
    component: lazyRouteComponent(() => import('./pages/Shops'), 'Shops'),
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/play',
    component: lazyRouteComponent(() => import('./pages/Play'), 'Play'),
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/about',
    component: lazyRouteComponent(() => import('./pages/About'), 'About'),
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/join',
    component: lazyRouteComponent(() => import('./pages/Join'), 'Join'),
  }),
];
export const makeRouter = (options: { history?: RouterHistory; scrollRestoration?: boolean } = {}) =>
  createRouter({
    routeTree: root.addChildren(routes),
    // Where there's no mouse, a finger that starts to scroll would count as an intention
    defaultPreload: matchMedia('(hover: hover)').matches && 'intent',
    defaultPreloadDelay: 200, // passing over cards isn't an intention yet
    defaultErrorComponent: Broken,
    scrollRestoration: true,
    ...options,
  });
declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}
