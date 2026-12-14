/**
 * The cube and the era stage share one world (#28): the hero's cube stands over the same 3x3 plan, seen through the same
 * camera, as every era's object. The cube's canvas draws it at rest; as the hero scrolls out, the era stage takes it
 * over and lays it down into the plan's squares (eras/fold.ts). Both canvases read these constants, so the hand-off
 * happens at one scroll position and the two pictures meet there.
 *
 * - **Units.** The cube's world measures in cell pitches (1.08); the era stage's in plan squares (1). A cube point
 *   `(x, y, z)` is the era point `(x / UNIT, (y - FLOOR) / UNIT, z / UNIT)`: the cube's floor is the era stage's.
 * - **Scroll.** `hero progress` is `scrollY / hero height`, as CubeStage reports it. Below `HANDOFF` the cube's canvas
 *   draws the cube; from `HANDOFF` the era stage draws it, and lays it down by `SETTLED`.
 * - **Camera.** Over the hero the era stage's base camera stands back (`HERO_ZOOM`), so the whole cube clears the type
 *   as the old hero's did; it comes in to the eras' own framing as the cube is laid down, and stands back again as the
 *   plan folds back into the cube before Roles.
 */

/** Cube units per era unit: the cells' pitch, which is the plan's square. */
export const UNIT = 1.08;
/** The cube's floor (cube units, its centre at 0): the cube hovers a little over the plan, its bottom 0.62 squares up. */
export const FLOOR = -2.25;
/** The hero progress at which the era stage takes the cube over (the cube's canvas has let go of its light by then). */
export const HANDOFF = 0.15;
/** The hero progress by which every column of the cube has been laid into its square. */
export const SETTLED = 0.8;
/** The era stage's base camera's zoom while it frames the whole cube (the hero, and the close before Roles). */
export const HERO_ZOOM = 0.7;
