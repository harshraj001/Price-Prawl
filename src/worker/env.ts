import type { Context } from 'hono';
export interface Bindings {
  DB: D1Database;
  ASSETS: Fetcher;
  LOOKUPS: RateLimit;
  WRITES: RateLimit;
  ORIGIN: string;
  /** Where old prices are read from. */
  HISTORY_URL?: string;
  VAPID_PUBLIC: string;
  VAPID_PRIVATE: string;
}
export interface User {
  id: string;
  session: string;
}
export type App = { Bindings: Bindings; Variables: { user: User | null } };
export type Ctx = Context<App>;
import type { Problem } from '../shared/types';
/** An error we expected, with words the visitor can use. */
export class Oops extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 502 | 503,
    readonly body: Problem,
  ) {
    super(body.error);
  }
}
