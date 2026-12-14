import { describe, expect, it } from "vitest";
import { ERAS, rampAt, type Stop } from "../../theme/eras";
import { LIGHT_ERAS, RAMP_GLSL, rampGlsl } from "./ramps";

/**
 * Runs a generated ramp function in JS: it is a starting colour and a list of `mix(c, colour, clamp((t - a) / b))`
 * steps, read back out of the GLSL text, so this checks the shader's own numbers.
 */
function runGlsl(source: string, t: number): number[] {
  const vec = (s: string) => s.split(",").map(Number);
  const start = /vec3 c = vec3\(([^)]+)\);/.exec(source)!;
  let c = vec(start[1]);
  for (const [, colour, a, b] of source.matchAll(/c = mix\(c, vec3\(([^)]+)\), clamp\(\(t - ([\d.]+)\) \/ ([\d.]+), 0\.0, 1\.0\)\);/g)) {
    const k = Math.min(1, Math.max(0, (t - Number(a)) / Number(b)));
    const to = vec(colour);
    c = c.map((x, i) => x + (to[i] - x) * k);
  }
  return c;
}

describe("the ramps in GLSL", () => {
  const ramps = LIGHT_ERAS.flatMap((id) => (["dawn", "dusk"] as const).map((dir) => [`${id} ${dir}`, ERAS[id].ramps![dir]] as [string, readonly Stop[]]));

  it("cover every light era, and the floor's chunk carries both of each", () => {
    expect(LIGHT_ERAS).toEqual(["nutri-ventures", "leo-burnett", "novabase"]);
    LIGHT_ERAS.forEach((_, i) => {
      expect(RAMP_GLSL).toContain(`vec3 pkDawn${i}(float t)`);
      expect(RAMP_GLSL).toContain(`vec3 pkDusk${i}(float t)`);
    });
  });

  it.each(ramps)("%s: the GLSL and the JS ramp agree at 50 points", (_, stops) => {
    const source = rampGlsl("ramp", stops);
    expect([...source.matchAll(/mix\(/g)]).toHaveLength(stops.length - 1);
    for (let i = 0; i < 50; i++) {
      const t = i / 49;
      const glsl = runGlsl(source, t);
      const js = rampAt(stops, t);
      glsl.forEach((v, k) => expect(v, `t ${t.toFixed(3)}`).toBeCloseTo(js[k], 4));
    }
  });

  it("writes every number as a GLSL float literal", () => {
    for (const [, body] of RAMP_GLSL.matchAll(/vec3\(([^)]+)\)/g)) {
      for (const n of body.split(",")) expect(n.trim()).toMatch(/^\d*\.\d+$|^\d+\.0$/);
    }
  });
});
