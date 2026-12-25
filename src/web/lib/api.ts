import { onlineManager, QueryClient, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { today } from '../../shared/days';
import type { Daily, Deal, Hit, ListView, Me, Problem, ProductView, Sale, Verdict } from '../../shared/types';
import { toast } from '../ui/toast';
import { settings } from './settings';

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
    ? // The server calls every cat Prawl, because it doesn't know what anyone named theirs
      { ...error.problem, error: error.problem.error.replace(/\bPrawl\b/g, () => settings().name) }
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

/** What to put above the words, without taking the blame for a shop or a price source that is busy. */
export function headline({ code }: Problem, name: string): string {
  if (!navigator.onLine) return 'No signal up here';
  if (code === 'busy') return 'No answer right now';
  if (code === 'too-fast') return 'Slow down a little';
  return `${name} knocked something over`;
}

/** Things that go wrong for a moment are asked for twice more. Someone who is busy, or tells us to slow down, isn't. */
export const askAgain = (count: number, error: Error): boolean =>
  count < 2 &&
  navigator.onLine &&
  !(error instanceof ApiError && (error.status < 500 || error.problem.code === 'busy'));

const MINUTE = 60_000;
// It takes for granted that a page starts with a connection, and would then never notice one coming back
if (globalThis.navigator?.onLine === false) onlineManager.setOnline(false);
export const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * MINUTE,
      gcTime: 30 * MINUTE,
      refetchOnWindowFocus: false,
      // Without this, a request made with no signal waits in silence. We'd rather say so, and ask again once it's back
      networkMode: 'always',
      refetchOnReconnect: true,
      retry: askAgain,
    },
    mutations: { networkMode: 'always' },
  },
});

export type Example = Hit & { answer: Verdict['answer'] };
/** What index.html asked for before any script was here. It's good for one answer. */
async function firstCall<T>(path: string, signal?: AbortSignal): Promise<T> {
  const page = globalThis as { asked?: { path: string; answer: Promise<Response> } | undefined },
    { asked } = page;
  if (asked?.path !== path) return call<T>(path, signal && { signal });
  page.asked = undefined;
  return read<T>(await asked.answer);
}
export const productQuery = (key: string) =>
  queryOptions({
    queryKey: ['product', key],
    queryFn: ({ signal }) => firstCall<ProductView>(`/products/${key}`, signal),
    refetchOnWindowFocus: true, // a tab can sleep for days and still say "now"
    retryOnMount: false, // the way to the page asks already, and a refusal can be here before the page is
  });
export const searchQuery = (q: string) =>
  queryOptions({
    queryKey: ['search', q],
    queryFn: ({ signal }) => call<{ hits: Hit[] }>(`/search?q=${encodeURIComponent(q)}`, { signal }),
    enabled: q.length > 1,
  });
interface Deals {
  deals: Deal[];
  /** How many products we know the usual price of. */
  known: number;
  at: number;
}
export const dealsQuery = queryOptions({
  queryKey: ['deals'],
  queryFn: () => firstCall<Deals>('/deals'),
  refetchOnWindowFocus: true,
});
/** The best of each kind, for the home page. */
export const bestDealsQuery = queryOptions({
  queryKey: ['deals', 'best'],
  queryFn: () => call<Deals>('/deals?few'),
  refetchOnWindowFocus: true,
});
export const salesQuery = queryOptions({
  queryKey: ['sales'],
  queryFn: () => call<{ sales: Sale[]; at: number }>('/sales'),
});
/** The first few, for the home page on a day with no drops of our own to show. */
export const bestSalesQuery = queryOptions({
  queryKey: ['sales', 'best'],
  queryFn: () => call<{ sales: Sale[]; at: number }>('/sales?few'),
});
export const examplesQuery = queryOptions({
  queryKey: ['examples'],
  queryFn: () => call<{ examples: Example[] }>('/examples'),
  staleTime: 15 * MINUTE,
});
export const dailyQuery = queryOptions({
  queryKey: ['daily'],
  queryFn: () => firstCall<Daily>('/daily'),
  refetchOnReconnect: (query) => !query.state.data,
  refetchOnWindowFocus: (query) => !!query.state.data && query.state.data.day !== today() && 'always',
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

/** Any change to someone's list refreshes everything that shows it. If it fails they hear about it, wherever they are by then. */
export function useChange<T, A>(run: (input: A) => Promise<T>, quiet = false) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: run,
    onError: (error) => {
      if (!quiet) toast(problemOf(error).error);
    },
    onSettled: () =>
      Promise.all([cache.invalidateQueries({ queryKey: ['list'] }), cache.invalidateQueries({ queryKey: ['me'] })]),
  });
}
