import './style/base.css';
import './style/parts.css';
import './style/pages.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { makeRouter } from './app';
import { client } from './lib/api';
import { worker } from './lib/push';
import { isCalm, subscribe } from './lib/settings';

// After an update, the files this tab knows about are gone, and one reload brings the new ones. Leaving a page while
// it's still loading looks the same from here, so this first asks whether there really is an update
addEventListener('vite:preloadError', () => {
  void fetch('/', { cache: 'no-store' })
    .then((answer) => answer.text())
    .then((page) => {
      const last = Number(sessionStorage.getItem('reloaded') ?? 0);
      if (page.includes(new URL(import.meta.url).pathname) || Date.now() - last < 60_000) return;
      sessionStorage.setItem('reloaded', String(Date.now()));
      location.reload();
    })
    .catch(() => {});
});

// Leaving before a page has finished sliding in is fine, and no reason for an error in the console
addEventListener('unhandledrejection', (event) => {
  if (/view ?transition/i.test(String((event.reason as Error | null)?.message))) event.preventDefault();
});

const router = makeRouter();
// Pages slide in, except the first: it has nothing to slide in from, and Safari's engine can crash on that
const settled = router.subscribe('onRendered', () => {
  settled();
  const slide = () => {
    router.options.defaultViewTransition = !isCalm() && 'startViewTransition' in document;
  };
  slide();
  subscribe(slide);
});

// React replaces the page the build has drawn. Once the router is ready it can do that in one go, and a letter someone
// types at that moment isn't lost
void router.load().finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  ),
);
if (import.meta.env.PROD) addEventListener('load', () => void worker());
