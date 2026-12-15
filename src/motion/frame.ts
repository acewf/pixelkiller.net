/** The time of the frame being drawn (ms): the same for every scroll event and callback of one frame. */
const frameTime = (): number => {
  const t = typeof document === "undefined" ? null : document.timeline?.currentTime;
  return typeof t === "number" ? t : performance.now();
};

const read = { at: Number.NaN, y: 0 };

/**
 * The page's scroll position, read once a frame, for everything that follows the scroll on every frame (the era stage,
 * the header's marker, the chrome's inks). Reading it makes the browser restyle what is pending first; read by each of
 * them in turn, after the one before had written, the frame was restyled once per reader before its own pass. The first
 * reader of a frame pays for the frame's pending style (its animations, at worst), the rest share that number.
 */
export function frameScrollY(): number {
  const now = frameTime();
  if (now !== read.at) {
    read.at = now;
    read.y = window.scrollY;
  }
  return read.y;
}
