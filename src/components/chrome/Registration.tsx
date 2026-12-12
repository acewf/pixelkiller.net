const CORNERS = ["tl", "tr", "bl", "br"] as const;

/** Four registration crosses, one per viewport corner. They draw in with a 45 ms stagger. */
export function Registration() {
  return (
    <>
      {CORNERS.map((corner) => (
        <svg
          key={corner}
          viewBox="0 0 14 14"
          aria-hidden="true"
          focusable="false"
          className={`pk-chrome pk-reg pk-reg--${corner}`}
        >
          <path d="M7 0V14" pathLength="1" />
          <path d="M0 7H14" pathLength="1" />
        </svg>
      ))}
    </>
  );
}
