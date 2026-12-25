/** The camera: how many units tall the picture is, and where its bottom edge sits. */
export const VIEW = { high: 10, floor: -1.15, eye: 10, dist: 22 };

/** Where the game's run starts and ends, from 0 to 1. */
export const RUN = { from: 0.015, to: 0.985 };

/**
 * Prices are measured on the front walls, at z = 0. This says where something nearer or further away has to be
 * to look as if it were at that x and y. `across` is how many units wide the view is.
 */
export function seenAt(x: number, y: number, z: number, across: number): [number, number, number] {
  const scale = (VIEW.dist - z) / VIEW.dist;
  return [across / 2 + (x - across / 2) * scale, VIEW.eye + (y - VIEW.eye) * scale, z];
}
