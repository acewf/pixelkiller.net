/**
 * Left-edge ruler: a minor tick every 12 px and a major one every 60 px. The
 * accent tick is the scroll progress, driven by a scroll timeline in CSS, so it
 * costs no JavaScript and rests at the top where timelines are unsupported.
 */
export function Ruler() {
  return (
    // Wide screens only: the ruler needs the shell's side padding to clear the text.
    <div
      aria-hidden="true"
      data-chrome-ink
      className="pk-chrome pk-ruler pointer-events-none fixed top-[76px] bottom-[76px] left-[18px] z-91 w-[22px] text-[color-mix(in_srgb,var(--pk-ink)_42%,transparent)] @container-size max-desk:hidden motion-safe:origin-[50%_0] motion-safe:animate-[pk-grow-y_var(--pk-dur-4)_var(--pk-ease-out)_calc(var(--pk-stagger)*4)_both]"
    >
      <span className="pk-ruler__tick absolute top-0 left-0 h-[2px] w-[22px] bg-accent" />
    </div>
  );
}
