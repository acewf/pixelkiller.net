/**
 * The pixel-kill renderer: one instanced voxel grid (a cube per 9-16 px cell of the
 * viewport) that plays three choreographies, ported from public/lab/opus-pixel-kill
 * and public/lab/combo-signal-kill:
 *
 * - `kill`: the voxels of the old page fly out from the origin and shrink away;
 * - `assemble`: they arrive from depth and settle into the grid;
 * - `intro`: they unpack out of the 3x3x3 mark.
 *
 * `dir` reverses kill and assemble: with -1 (Back) the old page recedes into the screen and
 * the new one falls in from the viewer. A fourth mode, `dither`, swaps cells in hash order
 * (the reduced-motion swap).
 *
 * Draws are flat by default: the voxels are a curtain in one tone, which is all the overlay tier can
 * do, since it cannot read the page's pixels. The html-in-canvas stage passes a `TexturedKit`
 * (renderers/pixelKillTextured, imported by that stage alone), which splices the page-sampling GLSL
 * into the same shaders; a frame that carries a `texture` then draws the voxels with the page's own
 * pixels (`uFlat` = 0). Without the kit the sampling code is not in the shader, and not in the
 * download.
 *
 * Only the two stages import this file. Durations come from the caller (progress runs 0..1);
 * the per-voxel easings are the token curves from glsl/chunks.
 */
import { linkProgram, uniformLocations } from "../core/program";
import type { Rgb } from "../core/types";
import { EASING } from "../glsl/chunks";
import { UNIT_CUBE_STRIDE, unitCube, VOXEL } from "../glsl/voxel";
import { createRng } from "../scene/random";

export type KillMode = "kill" | "assemble" | "intro" | "dither";

/**
 * Shader seconds a mode's choreography spans, so a caller's 0..1 progress covers all of it. These are
 * the lab's per-voxel schedule, not durations: the real time comes from the caller (tokens: kill).
 */
const SPAN: Record<Exclude<KillMode, "dither">, number> = { kill: 1.5, assemble: 1.75, intro: 3.35 };
/** Shader seconds before the assemble's first voxel shows (the nearest cell's delay); the same number is in the vertex shader. */
const ASSEMBLE_DELAY = 0.14;
/** The share of the assemble's progress that is dead time: an assemble with nothing under it starts after it. */
export const ASSEMBLE_LEAD_IN = ASSEMBLE_DELAY / SPAN.assemble;
/**
 * The share of the assemble's progress by which most cells are in the frame and have grown in: the new page reads as
 * arriving. (Back's cells fall in from the viewer, past the edges of the frame at first: measured, about 0.25.)
 */
export const ASSEMBLE_SHOWN = (ASSEMBLE_DELAY + 0.36) / SPAN.assemble;
const MODE_INDEX: Record<Exclude<KillMode, "dither">, number> = { kill: 0, assemble: 1, intro: 2 };

const CELL_MIN = 9;
const CELL_MAX = 16;
/** Cells across the shorter side: the cell size follows the viewport so the voxel count stays near 6,400. */
const CELLS_ACROSS = 64;
const SEED = 1337;

/** The GLSL the textured path adds; the flat renderer needs none of it (see renderers/pixelKillTextured). */
export interface TexturedKit {
  /** Declares `vec4 avg`: the premultiplied average of the page under the cell. */
  sampleCell: string;
  /** Fragment statement that sets `col` from the page texture for a front face. */
  frontFace: string;
  /** The dither's fragment shader, which shows the page's pixels in the cells that have flipped. */
  dither: string;
}

const FLAT_KIT: TexturedKit = {
  sampleCell: "vec4 avg = vec4(0.0);",
  frontFace: "col = uGround * vShade;",
  dither: "",
};

const vertexSource = (kit: TexturedKit) => /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aCell; layout(location=3) in vec4 aRnd;
uniform sampler2D uTex;
uniform vec2 uView, uGrid, uOrigin; uniform float uCell, uT, uPersp, uMip, uFlat, uDir, uHoldFrom, uJitter; uniform int uMode; uniform vec3 uGround;
uniform vec4 uHold;
out vec2 vUv; out vec2 vLocal; out vec3 vCol; out float vShade, vAccent, vFront, vEdge;
const int LIVE[23] = int[23](0,1,2,3,5,6,7,8,9,10,11,12,14,15,16,17,18,19,20,21,23,25,26);
${EASING}${VOXEL}
void main(){
  vec2 c = (aCell + 0.5) * uCell;
  ${kit.sampleCell}
  float T = uT;
  float dist = length(c - uOrigin) / length(uView);
  vec3 axis = normalize(aRnd.zxy * 2.0 - 1.0 + vec3(0.0, 0.0, 1e-3));
  vec3 off = vec3(0.0); float ang = 0.0, scl = 1.0, acc = 0.0, edge = 0.0;
  if (uMode == 0) {                       // kill the outgoing page
    float d = dist * 0.55 + aRnd.x * 0.12;
    float t = clamp((T - d) / 0.8, 0.0, 1.0); float e = pkEaseOut(t);
    vec2 dir = normalize(c - uOrigin + vec2(1e-3));
    if (uDir > 0.0) { off.xy = dir * (40.0 + 260.0 * aRnd.y) * e; off.y += 760.0 * t * t; off.z = (90.0 + 520.0 * aRnd.z) * e; }
    else { off.xy = -dir * (30.0 + 120.0 * aRnd.y) * e; off.z = -(400.0 + 2200.0 * aRnd.z) * e; }   // back: recede into the screen
    ang = e * (1.5 + 5.0 * aRnd.w) * sign(aRnd.y - 0.5);
    scl = 1.0 - smoothstep(0.3, 0.8, t);
    acc = step(mix(0.88, 0.975, uFlat), aRnd.w) * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.1, 0.42, t));
    edge = smoothstep(0.0, 0.12, t);
  } else if (uMode == 1) {                // assemble the incoming page
    float d = ${ASSEMBLE_DELAY.toFixed(2)} + dist * 0.55 + aRnd.y * 0.12;
    // The held rect (the arriving page's title) lands by uHoldFrom, then shivers by whole pixels until it settles.
    bool held = uHold.z > 0.0 && all(greaterThanEqual(c, uHold.xy)) && all(lessThan(c, uHold.xy + uHold.zw));
    if (held) d = min(d, max(0.0, uHoldFrom - 0.75));
    float t = clamp((T - d) / 0.75, 0.0, 1.0); float e = pkEaseSnap(t);
    vec3 start = uDir > 0.0 ? vec3((aRnd.xy * 2.0 - 1.0) * 240.0, -1500.0 - 900.0 * aRnd.z)
                            : vec3((aRnd.xy * 2.0 - 1.0) * 160.0, (300.0 + 420.0 * aRnd.z) * min(1.0, uPersp / 1944.0)); // back: falls in from the viewer, as near on a phone's short lens as on a 1440 screen's
    off = start * (1.0 - e);
    if (held && uJitter > 0.0 && t >= 1.0)
      off.xy += floor(fract(sin(vec2(dot(aCell, vec2(12.9898, 78.233)), dot(aCell, vec2(39.35, 11.13))) + uJitter * vec2(1.7, 2.3)) * 43758.5453) * 5.0) - 2.0;
    ang = (1.0 - clamp(e, 0.0, 1.0)) * (2.0 + 4.0 * aRnd.w);
    scl = smoothstep(0.0, 0.18, t);
    edge = 1.0 - smoothstep(0.55, 1.0, t);
    acc = step(mix(0.93, 0.98, uFlat), aRnd.w) * (1.0 - smoothstep(0.0, 0.55, t)) * step(1e-3, t);
  } else {                                // intro: out of the 3x3x3 mark
    int s = LIVE[min(int(aRnd.x * 23.0), 22)];
    vec3 sc = vec3(float(s % 3), float((s / 3) % 3), float(s / 9)) - 1.0;
    float S = min(uView.x, uView.y) * 0.105;
    vec3 local = sc * S + (aRnd.yzw - 0.5) * S * 0.84;
    local = pkRot(local, vec3(1.0, 0.0, 0.0), -0.52);
    local = pkRot(local, vec3(0.0, 1.0, 0.0), 0.785 + T * 0.75);
    vec3 start = vec3(uView * 0.5, -260.0) + local;
    float appear = clamp((T - aRnd.w * 0.5) / 0.35, 0.0, 1.0);
    float d = 1.05 + (aCell.y / uGrid.y) * 0.5 + aRnd.w * 0.35;
    float t = clamp((T - d) / 0.95, 0.0, 1.0); float e = pkEaseInOut(t);
    off = (start - vec3(c, 0.0)) * (1.0 - e);
    ang = (1.0 - e) * (2.5 + 3.0 * aRnd.z);
    scl = mix(0.62, 1.0, e) * pkEaseOut(appear);
    acc = float(s == 2) * (1.0 - smoothstep(0.0, 0.5, t));
    edge = 1.0 - e;
  }
  bool empty = uFlat < 0.5 && avg.a < 0.012;
  if (empty || scl < 1e-3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float sz = uCell * scl;
  vec3 p = pkRot(aPos * sz, axis, ang), n = pkRot(aNor, axis, ang);
  vec3 w = vec3(c, -sz * 0.5) + off + p;
  w.z = min(w.z, uPersp * 0.8);
  float ww = (uPersp - w.z) / uPersp;
  gl_Position = vec4(w.x / uView.x * 2.0 - 1.0, 1.0 - w.y / uView.y * 2.0, (-w.z / 8000.0) * ww, ww);
  vFront = step(0.5, aNor.z);
  vUv = (c + aPos.xy * uCell) / uView;
  vLocal = abs(aNor.x) > 0.5 ? aPos.yz + 0.5 : abs(aNor.y) > 0.5 ? aPos.xz + 0.5 : aPos.xy + 0.5;
  float lam = max(dot(n, normalize(vec3(-0.35, -0.55, 0.75))), 0.0);
  float turned = smoothstep(0.0, 0.35, abs(ang));
  // Side faces take the shared tones (glsl/voxel), in a y-up frame: the grid's y runs down the screen.
  vShade = vFront > 0.5 ? mix(1.0, 0.5 + 0.6 * lam, turned) : pkFaceTone(vec3(n.x, -n.y, n.z)) + 0.2;
  vec3 straight = avg.a > 0.0 ? avg.rgb / avg.a : uGround;
  vCol = mix(uGround, straight, clamp(avg.a * 2.4, 0.0, 1.0));
  vAccent = acc; vEdge = edge;
}`;

const fragmentSource = (kit: TexturedKit) => /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec3 uAccent, uInk, uGround, uTone; uniform float uFlat;
in vec2 vUv; in vec2 vLocal; in vec3 vCol; in float vShade, vAccent, vFront, vEdge;
out vec4 o;
void main(){
  vec3 col;
  // The curtain: the cell's tone, held dark so the page it covers reads as a shadow of itself.
  if (uFlat > 0.5) col = mix(uGround, uTone, vFront > 0.5 ? 0.09 : 0.2) * vShade;
  else if (vFront > 0.5) { ${kit.frontFace} }
  else col = vCol * vShade;
  vec2 e2 = step(vec2(0.07), vLocal) * step(vLocal, vec2(0.93));
  col = mix(col, uInk, (1.0 - e2.x * e2.y) * vEdge * (uFlat > 0.5 ? 0.22 : 0.14));
  col = mix(col, uAccent, vAccent);
  o = vec4(col, 1.0);
}`;

/** The voxel program's two shader sources, flat unless a textured kit is given (exported for tests). */
export const voxelShaders = (kit?: TexturedKit) => ({ vertex: vertexSource(kit ?? FLAT_KIT), fragment: fragmentSource(kit ?? FLAT_KIT) });

const DITHER_VERTEX = /* glsl */ `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** Cells flip to the tone in hash order as `uMix` rises: a per-cell dither, no motion. */
const DITHER_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uView; uniform float uCell, uMix, uDpr; uniform vec3 uTone;
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 px = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 cell = floor(px / uCell);
  if (hash(cell) >= uMix) discard;
  o = vec4(uTone, 1.0);
}`;

const UNIFORMS = ["uTex", "uView", "uGrid", "uOrigin", "uCell", "uT", "uPersp", "uMip", "uFlat", "uDir", "uMode", "uGround", "uAccent", "uInk", "uTone", "uHold", "uHoldFrom", "uJitter"] as const;
const DITHER_UNIFORMS = ["uView", "uCell", "uMix", "uDpr", "uTone", "uTex", "uGround"] as const;

export interface PixelKillFrame {
  mode: KillMode;
  /** 0..1 through the mode's choreography. */
  progress: number;
  /** 1 forward, -1 for Back. */
  dir: 1 | -1;
  /** Where the effect spreads from, in CSS pixels. */
  origin: readonly [number, number];
  /** The curtain's tone (the killed cell's colour). */
  tone: Rgb;
  /** Dither only: 0..1 share of cells already flipped (textured: the share that show the page). */
  mix?: number;
  /** The page's pixels (textured kit only): the voxels carry them instead of the tone. */
  texture?: WebGLTexture | null;
  /** Level of the texture's mip chain that averages one voxel cell (the sides' colour). */
  mip?: number;
  /** Clears to the ground colour, opaque, instead of transparent: the real page below is hidden. */
  opaque?: boolean;
  /** Draws over the frame already in the buffer, colour and depth: the assemble over the shatter, in one frame. */
  over?: boolean;
  /**
   * Assemble only: the voxels in `rect` (CSS pixels: x, y, width, height; the arriving page's title) have landed by
   * progress `from`, and while `jitter` is not 0 they shiver by up to 2 whole pixels (a new `jitter` is a new shake).
   */
  hold?: { rect: readonly [number, number, number, number]; from: number; jitter: number };
}

export interface PixelKill {
  /** Lays the grid out for a viewport of `cssWidth` x `cssHeight` CSS pixels at `dpr`. */
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  draw(frame: PixelKillFrame): void;
  /** Leaves the canvas empty. */
  clear(): void;
  /** Fills the canvas with the ground colour, opaque (the closed curtain over a textured page). */
  fill(): void;
  /** The voxel cell size in CSS pixels (follows the viewport). */
  readonly cell: number;
  dispose(): void;
}

export interface PixelKillColours {
  ground: Rgb;
  ink: Rgb;
  accent: Rgb;
}

/**
 * Builds the renderer on a context created with a depth buffer. Resolves null when the
 * shaders fail to compile or the context is lost, so the caller falls back to a cut.
 */
export async function createPixelKill(
  gl: WebGL2RenderingContext,
  colours: PixelKillColours,
  signal?: AbortSignal,
  kit?: TexturedKit,
): Promise<PixelKill | null> {
  const [voxelProgram, ditherProgram] = await Promise.all([
    linkProgram(gl, voxelShaders(kit).vertex, voxelShaders(kit).fragment, "pixel-kill voxels", signal),
    linkProgram(gl, DITHER_VERTEX, kit?.dither || DITHER_FRAGMENT, "pixel-kill dither", signal),
  ]);
  if (!voxelProgram || !ditherProgram || gl.isContextLost()) return null;
  const voxel = { p: voxelProgram, u: uniformLocations(gl, voxelProgram, UNIFORMS) };
  const dither = { p: ditherProgram, u: uniformLocations(gl, ditherProgram, DITHER_UNIFORMS) };

  const vao = gl.createVertexArray();
  const emptyVao = gl.createVertexArray();
  const geometry = gl.createBuffer();
  const instances = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
  gl.bufferData(gl.ARRAY_BUFFER, unitCube(), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, UNIT_CUBE_STRIDE, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, UNIT_CUBE_STRIDE, 12);
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 0);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 24, 8);
  gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);

  // The flat curtain never reads the page, but the sampler needs something bound.
  const blank = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, blank);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  let width = 1;
  let height = 1;
  let dpr = 1;
  let cell = CELL_MIN;
  let cols = 1;
  let rows = 1;
  let count = 0;

  const resize = (cssWidth: number, cssHeight: number, nextDpr: number) => {
    width = Math.max(1, cssWidth);
    height = Math.max(1, cssHeight);
    dpr = nextDpr;
    cell = Math.max(CELL_MIN, Math.min(CELL_MAX, Math.round(Math.min(width, height) / CELLS_ACROSS)));
    cols = Math.ceil(width / cell);
    rows = Math.ceil(height / cell);
    count = cols * rows;
    const data = new Float32Array(count * 6);
    const rnd = createRng(SEED);
    for (let y = 0, k = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, k += 6) data.set([x, y, rnd(), rnd(), rnd(), rnd()], k);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  };

  const clear = (opaque?: Rgb) => {
    if (opaque) gl.clearColor(opaque[0], opaque[1], opaque[2], 1);
    else gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  };

  return {
    resize,
    get cell() {
      return cell;
    },
    clear: () => clear(),
    fill() {
      gl.viewport(0, 0, Math.round(width * dpr), Math.round(height * dpr));
      clear(colours.ground);
    },
    draw(frame) {
      gl.viewport(0, 0, Math.round(width * dpr), Math.round(height * dpr));
      const { ground, ink, accent } = colours;
      if (!frame.over) clear(frame.opaque ? ground : undefined);
      const textured = !!kit && !!frame.texture;
      if (frame.mode === "dither") {
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.useProgram(dither.p);
        gl.uniform2f(dither.u.uView, width, height);
        gl.uniform1f(dither.u.uCell, cell);
        gl.uniform1f(dither.u.uDpr, dpr);
        gl.uniform1f(dither.u.uMix, frame.mix ?? frame.progress);
        gl.uniform3f(dither.u.uTone, ...mixTone(ground, frame.tone));
        gl.uniform3f(dither.u.uGround, ...ground);
        if (textured) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, frame.texture ?? null);
          gl.uniform1i(dither.u.uTex, 0);
        }
        gl.bindVertexArray(emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        return;
      }
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(voxel.p);
      const u = voxel.u;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textured ? (frame.texture ?? blank) : blank);
      gl.uniform1i(u.uTex, 0);
      gl.uniform2f(u.uView, width, height);
      gl.uniform2f(u.uGrid, cols, rows);
      gl.uniform2f(u.uOrigin, frame.origin[0], frame.origin[1]);
      gl.uniform1f(u.uCell, cell);
      gl.uniform1f(u.uT, Math.min(1, Math.max(0, frame.progress)) * SPAN[frame.mode]);
      gl.uniform1f(u.uPersp, Math.max(width, height) * 1.35);
      gl.uniform1f(u.uMip, frame.mip ?? 0);
      gl.uniform1f(u.uFlat, textured ? 0 : 1);
      gl.uniform1f(u.uDir, frame.dir);
      gl.uniform1i(u.uMode, MODE_INDEX[frame.mode]);
      gl.uniform3f(u.uGround, ...ground);
      gl.uniform3f(u.uAccent, ...accent);
      gl.uniform3f(u.uInk, ...ink);
      gl.uniform3f(u.uTone, ...frame.tone);
      const hold = frame.mode === "assemble" ? frame.hold : undefined;
      gl.uniform4f(u.uHold, ...(hold?.rect ?? ([0, 0, 0, 0] as const)));
      gl.uniform1f(u.uHoldFrom, (hold?.from ?? 1) * SPAN.assemble);
      gl.uniform1f(u.uJitter, hold?.jitter ?? 0);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, count);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
    },
    dispose() {
      if (gl.isContextLost()) return;
      gl.deleteProgram(voxel.p);
      gl.deleteProgram(dither.p);
      gl.deleteVertexArray(vao);
      gl.deleteVertexArray(emptyVao);
      gl.deleteBuffer(geometry);
      gl.deleteBuffer(instances);
      gl.deleteTexture(blank);
    },
  };
}

/** The dither's flat colour: the tone, held dark like the voxel curtain's faces. */
function mixTone(ground: Rgb, tone: Rgb): Rgb {
  const k = 0.14;
  return [ground[0] + (tone[0] - ground[0]) * k, ground[1] + (tone[1] - ground[1]) * k, ground[2] + (tone[2] - ground[2]) * k];
}
