import { readStyles } from "@/test/styles";
import { W_MARKS } from "@/webgl/eras/director";
import { describe, expect, it } from "vitest";

/**
 * Below 900px an era's header steps to its built look as a state (eras.css, `data-built` on `.pk-era__head`), where
 * from 900px up the era stage scrubs `--w` on its marks. Both must name the same marks: one left out of the CSS would
 * stand built on a phone while its era is still unbuilt; one left out of the stage would never scrub on a desktop.
 */
describe("an era's header below 900px", () => {
  const css = readStyles();
  const list = (s: string) => s.split(",").map((x) => x.trim()).sort();

  it("takes --w from its state on the marks the stage scrubs from 900px up", () => {
    const inherit = css.match(/\.pk-era__head :is\(([^)]*)\)\s*\{\s*--w: inherit;\s*\}/);
    expect(inherit, "the marks inherit the header's --w").not.toBeNull();
    expect(list(inherit![1])).toEqual(list(W_MARKS));
  });

  it("is unbuilt at 0, and eases to its state only near the screen, with motion, on a screen below 900px", () => {
    const block = (media: string) => {
      const at = css.indexOf(`@media ${media} {`);
      expect(at, media).toBeGreaterThan(-1);
      return css.slice(at, css.indexOf("\n}\n", at));
    };
    expect(block("screen and (max-width: 899.98px)")).toMatch(/\.pk-era__head\[data-built="0"\]\s*\{\s*--w: 0;\s*\}/);
    expect(block("screen and (max-width: 899.98px) and (prefers-reduced-motion: no-preference)")).toMatch(
      /\.pk-era\[data-inview="1"\] \.pk-era__head\s*\{\s*transition: --w var\(--pk-dur-\d\) var\(--pk-ease-out\);\s*\}/,
    );
  });
});
