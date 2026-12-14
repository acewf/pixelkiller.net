/**
 * The textured half of the pixel-kill renderer: the GLSL that makes the voxels carry the real page's
 * pixels. Imported only by the html-in-canvas stage (webgl/core/htmlStage), so the overlay and css
 * tiers never download it.
 *
 * - `sampleCell`: the vertex shader reads the premultiplied average of the page under each cell from
 *   the texture's mip chain (the voxels' sides and sides' colour), and drops cells with nothing in them;
 * - `frontFace`: a voxel's front face samples the page at full resolution, so at rest the grid
 *   reassembles the page exactly (no seams: the faces tile the texture);
 * - `dither`: reduced motion. The canvas is cleared to the ground, and the cells whose hash is under
 *   `uMix` show the page's pixels.
 */
import type { TexturedKit } from "./pixelKill";

export const texturedKit: TexturedKit = {
  sampleCell: "vec4 avg = textureLod(uTex, c / uView, uMip);",
  frontFace: "vec4 t = texture(uTex, vUv); col = (t.rgb + uGround * (1.0 - t.a)) * vShade;",
  dither: /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uView; uniform float uCell, uMix, uDpr; uniform vec3 uTone, uGround; uniform sampler2D uTex;
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 px = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 cell = floor(px / uCell);
  if (hash(cell) >= uMix) discard;
  vec4 t = texture(uTex, px / uView);
  o = vec4(t.rgb + uGround * (1.0 - t.a), 1.0);
}`,
};
