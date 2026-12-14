/**
 * Leo Burnett's starburst stickers (spec #28, 4.10): flat bursts of our own with a word of ad-speak, as SVG markup for
 * the props layer. No brand's marks or lettering.
 */
/** A burst's outline in a 100 x 100 box: 14 points. */
export const POINTS = Array.from({ length: 28 }, (_, i) => {
  const a = (i * Math.PI) / 14;
  const r = i % 2 ? 37 : 49;
  return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
}).join(" ");

/** A burst in `fill` with `word` in `ink`, tilted. */
export const sticker = (word: string, fill: string, ink: string) =>
  `<svg viewBox="-4 -4 108 108" width="100%" height="100%" aria-hidden="true"><polygon points="${POINTS}" fill="#0b0b0b" transform="translate(4 5)"/><polygon points="${POINTS}" fill="${fill}" stroke="#0b0b0b" stroke-width="3"/><text x="50" y="59" text-anchor="middle" fill="${ink}" transform="rotate(-12 50 50)">${word}</text></svg>`;
