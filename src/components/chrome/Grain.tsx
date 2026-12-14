/**
 * Film grain over the whole page; never takes a click. One tiled 180px noise layer (its image is `.pk-grain` in
 * src/app/styles/chrome.css), overscanned by a tile on every side so the stepped translation never exposes an edge.
 * Static under reduced motion.
 */
export function Grain() {
  return (
    <div
      aria-hidden="true"
      className="pk-grain pointer-events-none fixed top-[-180px] left-[-180px] z-90 h-[calc(100%+360px)] w-[calc(100%+360px)] bg-size-[180px_180px] opacity-[0.07] mix-blend-overlay motion-safe:animate-[pk-grain_var(--pk-grain-cycle)_steps(1,end)_infinite]"
    />
  );
}
