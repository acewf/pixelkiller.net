import { describe, expect, it } from "vitest";
import { GLYPHS, glyph } from "@/components/eras/props/dotfont";
import { SERVING } from "@/components/eras/toys/logic";
import { boardBits, servingAt } from "./mobbit";

/** A tile's seven rows back out of the two words the shader reads. */
const rowsOf = (bits: Int32Array, tile: number) => Array.from({ length: 7 }, (_, r) => (bits[tile * 2 + (r > 3 ? 1 : 0)] >> ((r % 4) * 5)) & 31);

describe("Mobbit: the board", () => {
  it("calls A 027 at the top of the section and advances to A 031, reached as the row enters", () => {
    expect(SERVING).toBe(27);
    for (const row of [0.4, 0.6, 0.75]) {
      expect(servingAt(0, row)).toBe(27);
      expect(servingAt(row - 0.01, row)).toBe(30);
      expect(servingAt(row, row)).toBe(31);
      expect(servingAt(1, row)).toBe(31);
      let last = 27;
      const seen = new Set<number>();
      for (let k = 0; k <= 400; k++) {
        const n = servingAt(k / 400, row);
        expect(n).toBeGreaterThanOrEqual(last);
        seen.add(n);
        last = n;
      }
      expect([...seen]).toEqual([27, 28, 29, 30, 31]);
    }
  });

  it("has a 5 x 7 dot font as a uniform table: seven rows of five dots for each glyph, blank for any other", () => {
    expect(new Set(GLYPHS).size).toBe(GLYPHS.length);
    for (const ch of GLYPHS) {
      const g = glyph(ch);
      expect(g, ch).toHaveLength(7);
      for (const row of g) expect(row).toBeLessThan(32);
      if (ch !== " ") expect(g.some((row) => row > 0), ch).toBe(true);
    }
    expect(glyph("?")).toEqual([0, 0, 0, 0, 0, 0, 0]);
    // An A: a bar across the middle and two legs.
    expect(glyph("A")).toEqual([0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001]);
  });

  it("packs the ticket on the middle row, the desk on the bottom row and NOW SERVING on the top", () => {
    const bits = boardBits(31, 0);
    expect(rowsOf(bits, 3)).toEqual(glyph("A"));
    expect(rowsOf(bits, 4)).toEqual(glyph("3"));
    expect(rowsOf(bits, 5)).toEqual(glyph("1"));
    expect(rowsOf(bits, 6)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(rowsOf(bits, 7)).toEqual(glyph(">"));
    expect(rowsOf(bits, 8)).toEqual(glyph("3"));
    expect([0, 1, 2].map((t) => rowsOf(bits, t))).toEqual(["N", "O", "W"].map(glyph));
    // Scrolled by a glyph and its gap, the window shows the next letters.
    expect([0, 1, 2].map((t) => rowsOf(boardBits(31, 6), t))).toEqual(["O", "W", " "].map(glyph));
  });
});
