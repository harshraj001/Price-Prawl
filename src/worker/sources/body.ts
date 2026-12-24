/** Keeps a good answer nearby for a while. A refusal is never kept, or one "too many requests" would last just as long. */
export const keepFor = (seconds: number) => ({
  cacheEverything: true,
  cacheTtlByStatus: { '200-399': seconds, '400-599': -1 },
});

/** Counts what comes in and stops at a limit, because a page made to be huge could use up the whole run. */
export function upTo(limit: number, whenOver: 'stop' | 'fail'): TransformStream<Uint8Array, Uint8Array> {
  let left = limit;
  return new TransformStream({
    transform(chunk, controller) {
      left -= chunk.byteLength;
      if (left >= 0) controller.enqueue(chunk);
      else if (whenOver === 'stop') controller.terminate();
      else controller.error(new Error('That answer is too long'));
    },
  });
}
export async function jsonUpTo(answer: Response, limit: number): Promise<unknown> {
  if (!answer.body) return null;
  return new Response(answer.body.pipeThrough(upTo(limit, 'fail'))).json();
}
