import type { Camera, Object3D, Scene, WebGLRenderer } from 'three';

const LIMIT = 1500;

/** Lets the page answer a tap or a key before the next heavy step. */
export const breathe = (): Promise<void> => new Promise((done) => setTimeout(done));

/**
 * Gets shaders ready in the background, because drawing at once would freeze the page until they're done.
 * A busy browser sometimes never says that they are, so there's a limit. After that the first drawing does the waiting.
 */
export async function prepare(
  renderer: WebGLRenderer,
  what: Object3D,
  camera: Camera,
  scene: Scene | null = null,
): Promise<void> {
  let limit = 0;
  await Promise.race([
    renderer.compileAsync(what, camera, scene),
    new Promise((done) => {
      limit = window.setTimeout(done, LIMIT);
    }),
  ]);
  clearTimeout(limit);
}
