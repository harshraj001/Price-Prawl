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

const router = makeRouter({ defaultViewTransition: !isCalm() && 'startViewTransition' in document });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
if (import.meta.env.PROD) addEventListener('load', () => void worker());
