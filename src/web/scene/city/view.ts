/**
 * The camera: how many units tall the picture is, and where its bottom edge sits. It looks from far away through
 * a long lens, so houses near the edges show their fronts and not a long blank side.
 */
export const VIEW = { high: 10, floor: -1.15, eye: 18, dist: 52 };

/** How far the middle of the fish hangs above the lowest roof. */
export const FISH_UP = 1.2;

/** Where the game's run starts and ends, from 0 to 1. The whole cat fits beside both, also on a narrow phone. */
export const RUN = { from: 0.12, to: 0.89 };

/**
 * Where the mist ahead of the cat begins. `x` is the cat's place, from 0 to 1. The answer and `aspect` count in heights of the picture.
 * It leaves the cat's nose and a little of the road clear, so that there is something to decide on.
 */
export const mistFrom = (x: number, aspect: number): number => x * aspect + 0.17 + 0.03 * aspect;

/**
 * Prices are measured on the front walls, at z = 0. This says where something nearer or further away has to be
 * to look as if it were at that x and y. `across` is how many units wide the view is.
 */
export function seenAt(x: number, y: number, z: number, across: number): [number, number, number] {
  const scale = (VIEW.dist - z) / VIEW.dist;
  return [across / 2 + (x - across / 2) * scale, VIEW.eye + (y - VIEW.eye) * scale, z];
}
