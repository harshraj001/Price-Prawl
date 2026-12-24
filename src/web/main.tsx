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
import { isCalm } from './lib/settings';

// After an update, the files this tab knows about are gone. One reload brings the new ones
addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('reloaded') ?? 0);
  if (!navigator.onLine || Date.now() - last < 60_000) return;
  sessionStorage.setItem('reloaded', String(Date.now()));
  event.preventDefault();
  location.reload();
});

// Leaving before a page has finished sliding in is fine, and no reason for an error in the console
addEventListener('unhandledrejection', (event) => {
  if (/view ?transition/i.test(String((event.reason as Error | null)?.message))) event.preventDefault();
});

const router = makeRouter({ defaultViewTransition: !isCalm() && 'startViewTransition' in document });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
if (import.meta.env.PROD) addEventListener('load', () => void worker());
