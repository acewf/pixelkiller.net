import { describe, expect, it } from "vitest";
import { FACES } from "./ScoreCube";

describe("the score cube's faces", () => {
  it("shows each visible cell's face once: the top layer's tops, the +x side and the front", () => {
    expect(new Set(FACES.map((f) => `${f.face}:${f.index}`)).size).toBe(27);
    const at = (i: number) => [i % 3, Math.floor(i / 9), Math.floor(i / 3) % 3];
    for (const f of FACES) {
      const [x, y, z] = at(f.index);
      if (f.face === "top") expect(y).toBe(2);
      if (f.face === "x") expect(x).toBe(2);
      if (f.face === "z") expect(z).toBe(2);
    }
  });
  it("puts the front-left top cell at the mark's left corner and the far corner at its top", () => {
    expect(FACES[2]).toMatchObject({ face: "top", index: 24 });
    expect(FACES[0]).toMatchObject({ face: "top", index: 18 });
    expect(FACES[8]).toMatchObject({ face: "top", index: 26 });
  });
});
