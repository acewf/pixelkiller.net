/** Each corner's place: 18px in, 6px below 720px. Below 720px the bottom pair is gone: it lies on the body copy. */
const CORNERS = {
  tl: "top-[18px] left-[18px] max-tab:top-[6px] max-tab:left-[6px]",
  tr: "top-[18px] right-[18px] max-tab:top-[6px] max-tab:right-[6px]",
  bl: "bottom-[18px] left-[18px] max-tab:hidden",
  br: "bottom-[18px] right-[18px] max-tab:hidden",
} as const;

/** Four registration crosses, one per viewport corner. They draw in with a 45 ms stagger. */
export function Registration() {
  return (
    <>
      {(Object.keys(CORNERS) as (keyof typeof CORNERS)[]).map((corner) => (
        <svg
          key={corner}
          viewBox="0 0 14 14"
          aria-hidden="true"
          focusable="false"
          data-chrome-ink
          className={`pk-chrome pk-reg pk-reg--${corner} pointer-events-none fixed z-91 size-[14px] text-[color-mix(in_srgb,var(--pk-ink)_42%,transparent)] max-tab:size-[10px] ${CORNERS[corner]}`}
        >
          <path d="M7 0V14" pathLength="1" />
          <path d="M0 7H14" pathLength="1" />
        </svg>
      ))}
    </>
  );
}
