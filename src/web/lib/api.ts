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
  const answer = await fetch(`/api${path}`, {
    method,
    ...(signal && { signal }),
    ...(method !== 'GET' && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
  });
  const data: unknown = await answer.json().catch(() => null);
  if (!answer.ok)
    throw new ApiError(
      answer.status,
      (data as Problem | null)?.error
        ? (data as Problem)
        : { code: 'broken', error: 'Something went wrong. Try again in a moment.' },
    );
  // A login page on hotel Wi-Fi answers "fine" too, with something that isn't ours
  if (data === null) throw new Error(`No data from ${path}`);
  return data as T;
}

const MINUTE = 60_000;
export const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * MINUTE,
      gcTime: 30 * MINUTE,
      refetchOnWindowFocus: false,
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status < 500),
    },
  },
});

export type Example = Hit & { answer: Verdict['answer'] };
export const productQuery = (key: string) =>
  queryOptions({
    queryKey: ['product', key],
    queryFn: ({ signal }) => call<ProductView>(`/products/${key}`, { signal }),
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
});
export const examplesQuery = queryOptions({
  queryKey: ['examples'],
  queryFn: () => call<{ examples: Example[] }>('/examples'),
  staleTime: 15 * MINUTE,
});
export const dailyQuery = queryOptions({ queryKey: ['daily'], queryFn: () => call<Daily>('/daily') });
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
