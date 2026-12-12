import { describe, expect, it } from "vitest";
import { ease } from "../../motion/tokens";
import { EASING } from "./chunks";

describe("EASING chunk", () => {
  it.each(Object.entries(ease))("carries the %s curve from the motion tokens", (name, curve) => {
    const constant = `PK_EASE_${name === "inout" ? "INOUT" : name.toUpperCase()}`;
    const match = new RegExp(`const vec4 ${constant} = vec4\\(([^)]+)\\);`).exec(EASING);
    expect(match, constant).not.toBeNull();
    expect(match![1].split(",").map(Number)).toEqual([...curve]);
  });

  it("writes every constant as a GLSL float literal", () => {
    for (const [, body] of EASING.matchAll(/const vec4 \w+ = vec4\(([^)]+)\);/g)) {
      for (const n of body.split(",")) expect(n.trim()).toMatch(/^\d*\.\d+$|^\d+\.0$/);
    }
  });
});
