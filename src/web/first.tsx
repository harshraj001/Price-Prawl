import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { renderToString } from 'react-dom/server';
import { makeRouter } from './app';
import { client } from './lib/api';

/** The home page as plain HTML. The build puts it in index.html, so there is something to see before any script runs. */
export async function firstFrame(): Promise<string> {
  const router = makeRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    scrollRestoration: false, // or the router writes a script into the page, which our security headers refuse
  });
  await router.load();
  return renderToString(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
