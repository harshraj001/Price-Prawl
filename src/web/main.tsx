import './style/base.css';
import './style/parts.css';
import './style/pages.css';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  RouterProvider,
  useSearch,
} from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { client, dealsQuery, productQuery, searchQuery } from './lib/api';
import { worker } from './lib/push';
import { isCalm } from './lib/settings';
import { Home } from './pages/Home';
import { Missing } from './pages/Missing';
import { Shell } from './ui/Shell';

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, 2000) : '';
const root = createRootRoute({ component: Shell, notFoundComponent: Missing });
const product = lazyRouteComponent(() => import('./pages/Product'), 'Product');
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
    component: product,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/find',
    validateSearch: (search: Record<string, unknown>) => ({ q: text(search['q']) }),
    loaderDeps: ({ search }) => search,
    loader: ({ deps }) => {
      if (deps.q.length > 1) void client.prefetchQuery(searchQuery(deps.q));
    },
    component: lazyRouteComponent(() => import('./pages/Find'), 'Find'),
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/deals',
    loader: () => {
      void client.prefetchQuery(dealsQuery);
    },
    component: lazyRouteComponent(() => import('./pages/Deals'), 'Deals'),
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
const router = createRouter({
  routeTree: root.addChildren(routes),
  defaultPreload: 'intent',
  scrollRestoration: true,
  defaultViewTransition: !isCalm() && 'startViewTransition' in document,
});
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
if (import.meta.env.PROD) addEventListener('load', () => void worker());
