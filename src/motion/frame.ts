/** The time of the frame being drawn (ms): the same for every scroll event and callback of one frame. */
const frameTime = (): number => {
  const t = typeof document === "undefined" ? null : document.timeline?.currentTime;
  return typeof t === "number" ? t : performance.now();
};

const read = { at: Number.NaN, y: 0 };

// A scroll (the visitor's, or a programmatic one: Back's restore, a deep link) makes the last reading stale at once. Its
// event comes before the next frame's readers, which the timeline alone would have handed the position before the jump.
if (typeof window !== "undefined") {
  window.addEventListener("scroll", () => void (read.at = Number.NaN), { capture: true, passive: true });
}

/**
 * The page's scroll position, read once a frame, for everything that follows the scroll on every frame (the era stage,
 * the header's marker, the chrome's inks). Reading it makes the browser restyle what is pending first; read by each of
 * them in turn, after the one before had written, the frame was restyled once per reader before its own pass. The first
 * reader of a frame pays for the frame's pending style (its animations, at worst), the rest share that number.
 *
 * Not a window of time: on a slow frame (software GL draws one in 50 to 130 ms) a reader late in the frame would read
 * again, restyling the page between the others, which is what the sharing is for.
 */
export function frameScrollY(): number {
  const now = frameTime();
  if (now !== read.at) {
    read.at = now;
    read.y = window.scrollY;
  }
  return read.y;
}
