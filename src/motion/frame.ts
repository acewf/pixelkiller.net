/** The time of the frame being drawn (ms): the same for every scroll event and callback of one frame. */
const frameTime = (): number => {
  const t = typeof document === "undefined" ? null : document.timeline?.currentTime;
  return typeof t === "number" ? t : performance.now();
};

/** A reading is shared only this long (ms) after it was taken: the callbacks of one frame run within it. */
const SHARED_FOR = 8;

const read = { at: Number.NaN, wall: Number.NEGATIVE_INFINITY, y: 0 };

// A scroll (the visitor's, or a programmatic one now reported) makes the last reading stale at once.
if (typeof window !== "undefined") {
  window.addEventListener("scroll", () => void (read.at = Number.NaN), { capture: true, passive: true });
}

/**
 * The page's scroll position, read once a frame, for everything that follows the scroll on every frame (the era stage,
 * the header's marker, the chrome's inks). Reading it makes the browser restyle what is pending first; read by each of
 * them in turn, after the one before had written, the frame was restyled once per reader before its own pass. The first
 * reader of a frame pays for the frame's pending style (its animations, at worst), the rest share that number.
 *
 * Shared only within the frame and the few milliseconds its callbacks take: the document timeline's time stands still
 * between frames, so a call from a promise or a timer after a jump (Back's scroll restored, a deep link) reads afresh
 * rather than the position before it.
 */
export function frameScrollY(): number {
  const now = frameTime();
  const wall = performance.now();
  if (now !== read.at || wall - read.wall > SHARED_FOR) {
    read.at = now;
    read.wall = wall;
    read.y = window.scrollY;
  }
  return read.y;
}
