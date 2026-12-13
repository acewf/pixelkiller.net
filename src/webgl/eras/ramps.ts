/**
 * The dawn and dusk ramps in GLSL (spec #28, 3.10), generated from the stops in src/theme/eras.ts, the one source
 * the corridors' CSS gradients and the chrome's ink (components/eras/ground.ts) read too.
 *
 * A ramp is bound to the document: it runs down its corridor between 10% and 90% of the corridor's height
 * (`RAMP_INSET`), linear in sRGB between stops, exactly as the corridor's CSS gradient does, so no line of text ever
 * sits on an in-between tone. The director passes the four band edges of the light era nearest the viewport
 * (`uBand`: the dawn's start and end, the dusk's start and end, in device px from the top of the viewport) and which
 * light era that is (`uRamp`). `pkGroundAt(fc, lead, lite)` is the ground under a fragment: the dawn read forwards,
 * the dusk backwards; `lite` is how far into the light the fragment is (0 on the dark ground, 1 on the era's own).
 * `lead` runs the light ahead of the band (the floor passes it beside the text column, never inside it).
 */
import type { ChapterId } from "@/content/career";
import { ERAS, hexToRgb, type Hex, type Stop } from "@/theme/eras";

/** The eras with a light ground, in the order `uRamp` counts them. */
export const LIGHT_ERAS = (Object.keys(ERAS) as ChapterId[]).filter((id) => ERAS[id].ramps);

const num = (n: number) => {
  const s = String(+n.toFixed(6));
  return s.includes(".") ? s : `${s}.0`;
};
const vec3 = (hex: Hex) => `vec3(${hexToRgb(hex).map((x) => num(x)).join(", ")})`;

/**
 * One ramp as a GLSL function `vec3 name(float t)`: the first stop, then a mix toward each next stop over its span.
 * For `t` inside a span every earlier mix is complete and every later one has not begun, so it is the same
 * piecewise-linear curve as `rampAt`.
 */
export function rampGlsl(name: string, stops: readonly Stop[]): string {
  const steps = stops
    .slice(1)
    .map(([p, c], i) => ` c = mix(c, ${vec3(c)}, clamp((t - ${num(stops[i][0])}) / ${num(p - stops[i][0])}, 0.0, 1.0));`)
    .join("");
  return `vec3 ${name}(float t){ vec3 c = ${vec3(stops[0][1])};${steps} return c; }`;
}

/** `a` for the first light era, `b` for the second, and so on: a chain of selects on `uRamp`. */
const select = (parts: readonly string[]) => parts.reduceRight((rest, part, i) => (i === parts.length - 1 ? part : `(uRamp < ${num(i + 0.5)} ? ${part} : ${rest})`), "");

/** Needs `uRes` (CAMERA_GLSL) declared before it. */
export const RAMP_GLSL = /* glsl */ `
uniform vec4 uBand;
uniform float uRamp;
${LIGHT_ERAS.map((id, i) => `${rampGlsl(`pkDawn${i}`, ERAS[id].ramps!.dawn)}\n${rampGlsl(`pkDusk${i}`, ERAS[id].ramps!.dusk)}`).join("\n")}
vec3 pkLiteInk(){ return ${select(LIGHT_ERAS.map((id) => vec3(ERAS[id].ink)))}; }
vec3 pkGroundAt(vec2 fc, float lead, out float lite){
  float y = uRes.y - fc.y;
  float dawn = clamp((y + lead - uBand.x) / max(uBand.y - uBand.x, 1.0), 0.0, 1.0);
  float dusk = clamp((y - lead - uBand.z) / max(uBand.w - uBand.z, 1.0), 0.0, 1.0);
  lite = dawn * (1.0 - dusk);
  return dusk > 0.0 ? ${select(LIGHT_ERAS.map((_, i) => `pkDusk${i}(1.0 - dusk)`))} : ${select(LIGHT_ERAS.map((_, i) => `pkDawn${i}(dawn)`))};
}
`;

/** `uBand` with no light era near: everything above the dawn, on the dark ground. */
export const NO_BAND = [1e6, 1e6 + 1, 2e6, 2e6 + 1] as const;
