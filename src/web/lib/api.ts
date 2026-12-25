import { QueryClient, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Daily, Deal, Hit, ListView, Me, Problem, ProductView, Verdict } from '../../shared/types';

/** Carries the words the server chose, which are always fit to show. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Problem,
  ) {
    super(problem.error);
  }
}
export const problemOf = (error: unknown): Problem =>
  error instanceof ApiError
    ? error.problem
    : {
        code: 'broken',
        error: navigator.onLine
          ? 'Something went wrong. Try again in a moment.'
          : "You're offline. Try again when you're back.",
      };

export async function call<T>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const { method = options.body === undefined ? 'GET' : 'POST', body, signal } = options;
  return read<T>(
    await fetch(`/api${path}`, {
      method,
      ...(signal && { signal }),
      ...(method !== 'GET' && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    }),
  );
}
async function read<T>(answer: Response): Promise<T> {
  const data: unknown = await answer.json().catch(() => null);
  if (!answer.ok)
    throw new ApiError(
      answer.status,
      (data as Problem | null)?.error
        ? (data as Problem)
        : { code: 'broken', error: 'Something went wrong. Try again in a moment.' },
    );
  // A login page on hotel Wi-Fi answers "fine" too, with something that isn't ours
  if (data === null) throw new Error(`No data from ${answer.url}`);
  return data as T;
}

const MINUTE = 60_000;
export const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * MINUTE,
      gcTime: 30 * MINUTE,
      refetchOnWindowFocus: false,
      // Without this, a request made with no signal waits in silence. We'd rather say so, and ask again once it's back
      networkMode: 'always',
      refetchOnReconnect: true,
      retry: (count, error) => count < 2 && navigator.onLine && !(error instanceof ApiError && error.status < 500),
    },
    mutations: { networkMode: 'always' },
  },
});

export type Example = Hit & { answer: Verdict['answer'] };
/** What index.html asked for before any script was here. It's good for one answer. */
function askedFor(key: string): Promise<Response> | undefined {
  const page = globalThis as { asked?: { key: string; answer: Promise<Response> } | undefined },
    { asked } = page;
  page.asked = undefined;
  return asked?.key === key ? asked.answer : undefined;
}
export const productQuery = (key: string) =>
  queryOptions({
    queryKey: ['product', key],
    queryFn: async ({ signal }) => {
      const answer = askedFor(key);
      return answer ? read<ProductView>(await answer) : call<ProductView>(`/products/${key}`, { signal });
    },
    refetchOnWindowFocus: true, // a tab can sleep for days and still say "now"
  });
export const searchQuery = (q: string) =>
  queryOptions({
    queryKey: ['search', q],
    queryFn: ({ signal }) => call<{ hits: Hit[] }>(`/search?q=${encodeURIComponent(q)}`, { signal }),
    enabled: q.length > 1,
  });
export const dealsQuery = queryOptions({
  queryKey: ['deals'],
  queryFn: () => call<{ deals: Deal[]; at: number }>('/deals'),
  refetchOnWindowFocus: true,
});
export const examplesQuery = queryOptions({
  queryKey: ['examples'],
  queryFn: () => call<{ examples: Example[] }>('/examples'),
  staleTime: 15 * MINUTE,
});
export const dailyQuery = queryOptions({
  queryKey: ['daily'],
  queryFn: () => call<Daily>('/daily'),
  refetchOnReconnect: (query) => !query.state.data, // it mustn't change in the middle of a game
});
export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: () => call<Me>('/me'),
  refetchOnWindowFocus: true,
  staleTime: MINUTE,
});
export const listQuery = queryOptions({
  queryKey: ['list'],
  queryFn: () => call<ListView>('/list'),
  refetchOnWindowFocus: true,
  staleTime: MINUTE,
});
export const findKey = (q: string) => call<{ key: string }>(`/find?q=${encodeURIComponent(q)}`);

/** Any change to someone's list refreshes everything that shows it. */
export function useChange<T, A>(run: (input: A) => Promise<T>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () =>
      Promise.all([cache.invalidateQueries({ queryKey: ['list'] }), cache.invalidateQueries({ queryKey: ['me'] })]),
  });
}
