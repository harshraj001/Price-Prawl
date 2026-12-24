import type { Bindings } from './env';
export async function readNote<T>(env: Bindings, name: string): Promise<{ value: T; at: number } | null> {
  const row = await env.DB.prepare('SELECT value, at FROM notes WHERE name = ?')
    .bind(name)
    .first<{ value: string; at: number }>();
  return row && { value: JSON.parse(row.value) as T, at: row.at };
}
export async function writeNote(env: Bindings, name: string, value: unknown): Promise<void> {
  await env.DB.prepare(
    'INSERT INTO notes (name, value, at) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value, at = excluded.at',
  )
    .bind(name, JSON.stringify(value), Date.now())
    .run();
}
