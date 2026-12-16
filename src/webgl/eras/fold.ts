/**
 * The cube and the plan (#28): the era stage's half of the hero's hand-off, and the close before Roles. Its own chunk,
 * fetched with the director's programs at mount.
 *
 * - **The hand-off.** Below `HANDOFF` the cube's canvas draws the hero's cube, in the era stage's camera by then
 *   (scene/camera.ts) and with its light let go. From `HANDOFF` this pass draws the same cells, lit by the same formula,
 *   so the cube's canvas can stop with nothing to see change; then, by `SETTLED` (both later on phones, scene/handoff
 *   `handoffSpan`), each column of the cube lays itself
 *   into its plan square, in the wave the hand-overs use (from the orange cell out): it drops onto the floor, its cells
 *   part into strips across the square (the bottom cell at the back), and the strips press flat into the square's tile.
 *   Hollow and dead cells fill in on the way down; the orange column takes the accent. Each cell keeps its era's tint
 *   and edge (scene/cellColours.ts) down to the floor and, pressed flat, keeps a quieter tint and its edge on its strip
 *   of the tile (`PLAN`), so the plan is the cube's index too. A column lands in the frame its square's tile appears on
 *   the floor (the bare floor's object, `PLAN`, gated by `pkPresent` at `vin = h`).
 * - **The plan's colour.** The bare floor's tiles are tinted only around the cube (`uPlan`, from the director): from
 *   the hero until Undrd's hand-over nears, and from the last era's hand-over back into the close. Under the eras, and
 *   as any piece leaves or lands on a tile, the plan is neutral, so it never fights an era's palette.
 * - **The close.** After the last era hands its pieces back to the bare floor, the same fold runs backwards before
 *   Roles: the tiles rise back into the cube, which stands over the plan, the career folded into one cube again, as
 *   Roles' index (the same jobs, one line each) scrolls over it.
 *
 * Matter: the cube's cells are the leaving object, the plan's pieces (`datumVoxels`) the arriving one. Every plan piece
 * is made by one cell of its column (a cell splits into the pieces of its strip), so `matterAt` counts the fold as it
 * counts a hand-over (`foldPieces`, the hook and fold.test.ts).
 */
import { career, CENTRE } from "@/content/career";
import { BASE, hexToRgb } from "@/theme/eras";
import { chromeState } from "@/components/chrome/chromeState";
import { linkProgram, uniformLocations } from "../core/program";
import type { StageFrame } from "../core/stage";
import { UNIT_CUBE_STRIDE, unitCube } from "../glsl/voxel";
import { buildCells, CELL_SCALE, DEAD_SCALE, PITCH } from "../scene/cells";
import { cellColours, planStrips, REST_TINT } from "../scene/cellColours";
import { FLOOR, frameNow, handedAt, handoffSpan, heroDpr, heroScroll, HERO_ZOOM, UNIT } from "../scene/handoff";
import { FACE_TONE } from "../glsl/voxel";
import { cellDelay, type Extent, fall, FLOOR_FALL, landAt, letGoAt, lin, ss } from "./build";
import { CAMERA_GLSL, NARROW, type Camera, type View } from "./camera";
import type { EraGlsl } from "./types";
import { SAFETY_GLSL, TILE } from "./floor";
import { RAMP_GLSL } from "./ramps";
import type { Vox } from "./types";
import { datumVoxels, POOL } from "./voxels";

const cells = buildCells(career).filter((c) => !c.reserved);
/** Each cell's era colour, as the cube's canvas draws it (none: the cell's own ink, so nothing changes). */
const colours = cellColours();
/** The cube's bottom face over the floor (era units): how far a column drops. */
const DROP = (-FLOOR - PITCH - CELL_SCALE / 2) / UNIT;
/** A plan square's tile (`PLAN`): its side and its height. */
const TILE_SIDE = 0.84;
const FLOATS = 16;

/** The fold's two objects and their pairing: the cube's cells (era units, `killed` drawn dead) and the plan's pieces. */
export function foldPieces(narrow: boolean, killed: ReadonlySet<number> = new Set()) {
  const n = Math.sqrt(POOL[narrow ? "narrow" : "wide"].plan / 9);
  const b = datumVoxels(narrow, [[0, 0, 0]]);
  const a: Vox[] = [];
  /** Per cell: its index in the cube, its strip's offset and width across its square, and its column's size. */
  const strips: { index: number; off: number; width: number }[] = [];
  const pairs: [number, number][] = [];
  for (let cz = 0; cz < 3; cz++)
    for (let cx = 0; cx < 3; cx++) {
      const column = cells.filter((c) => c.x === cx && c.z === cz).sort((p, q) => p.y - q.y);
      const first = a.length;
      const width = TILE_SIDE / column.length;
      column.forEach((c, k) => {
        const s = (c.solid ? CELL_SCALE * (killed.has(c.index) ? DEAD_SCALE : 1) : 1) / UNIT;
        a.push({ p: [cx - 1, ((c.y - 1) * PITCH - FLOOR) / UNIT, cz - 1], s: [s, s, s], c: [0, 0, 0], f: [0, 0, 0], part: c.solid && !killed.has(c.index) ? "cell" : "wire" });
        strips.push({ index: c.index, off: (k - (column.length - 1) / 2) * width, width });
      });
      // The square's pieces, back row first, each made by the cell whose strip it falls in.
      for (let q = 0; q < n * n; q++) pairs.push([first + Math.floor((q * column.length) / (n * n)), (cz * 3 + cx) * n * n + q]);
    }
  return { a, b, pairs, strips };
}

const VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 iA;
layout(location=4) in vec4 iB;
layout(location=5) in vec4 iC;
layout(location=6) in vec4 iD;
${CAMERA_GLSL}
uniform float uH;
out vec3 vN, vW, vEra; out vec2 vUv; out float vWire, vEm, vU;
void main(){
  if (uH >= iC.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float u = clamp((uH - iC.x) / (iC.y - iC.x), 0.0, 1.0);
  float a = smoothstep(0.0, 0.55, u), b = smoothstep(0.3, 0.75, u), c = smoothstep(0.45, 1.0, u);
  vec3 p = vec3(iA.x, mix(iA.y - ${DROP.toFixed(4)} * a, 0.02, c), mix(iA.z, iA.z + iB.x, b));
  vec3 s = vec3(mix(iA.w, ${TILE_SIDE}, b), mix(iA.w, 0.04, c), mix(iA.w, iB.y, b));
  vW = p + aPos * s;
  vN = aNor; vUv = aUv; vWire = iC.z; vEm = iC.w; vEra = iD.yzw; vU = u;
  gl_Position = pkClip(vW);
}`;

const v3 = (rgb: readonly number[]) => `vec3(${rgb.map((x) => x.toFixed(4)).join(", ")})`;
const INK = hexToRgb(BASE.ink);
const tiles = planStrips(colours);

/**
 * A plan tile's colour at plan point `pt` (floor.ts's tile: the top's tone and lit rim, or a wall's `side` tone), with
 * the era of the cell whose strip it is at `plan` (0..1): a 50% tint on its top and a lit edge in the era's colour round the strip.
 * The orange square stays the accent, a hollow cell's strip the plain tile. Needs `ACC` declared before it.
 */
const PLAN_GLSL = /* glsl */ `
const vec3 PK_TILE = ${v3(TILE)};
const vec3 PK_ERA[27] = vec3[27](${tiles.flatMap((s) => [0, 1, 2].map((k) => v3(s[k] ?? [0, 0, 0]))).join(", ")});
vec3 pkTile(vec2 pt, float top, float side, float plan){
  vec2 c = clamp(floor(pt + 1.5), 0.0, 2.0), f = pt + 1.5 - c;
  float w = ${TILE_SIDE} / float(PK_LEN), z = clamp(f.y - 0.08, 0.0, 0.839), k = floor(z / w);
  vec3 e = PK_ERA[int(c.y * 9.0 + c.x * 3.0 + k)];
  float acc = step(c.x, 0.5) * step(1.5, c.y), has = step(0.01, e.r + e.g + e.b) * plan * (1.0 - acc);
  z -= k * w;
  float tm = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), em = min(min(f.x, 1.0 - f.x) - 0.08, min(z, w - z));
  float tw = max(0.015, fwidth(tm)), ew = max(0.009, fwidth(em));
  vec3 t = mix(mix(PK_TILE, ACC, acc), e, 0.5 * has);
  vec3 col = top > 0.5 ? mix(t * 0.98, t * 1.45 + 0.05, 0.32 * (1.0 - smoothstep(0.095 - tw, 0.095 + tw, tm))) : t * side;
  return mix(col, e * 0.9, has * top * 0.85 * (1.0 - smoothstep(0.021 - ew, 0.021 + ew, em)));
}
`.replace("float(PK_LEN)", `(c == vec2(${CENTRE[0]}.0, ${CENTRE[2]}.0) ? 2.0 : 3.0)`);

/**
 * The bare floor's object (the director's generic program: before Undrd, after Novabase, and an era's until its module
 * lands): the plan's nine squares as thin raised tiles, each gated cell by cell, so the pieces that fly from them and
 * land on them are matter, not paint. Their colours are `pkTile`'s, tinted by `uPlan`.
 */
export const PLAN: EraGlsl = {
  head: `uniform float uPlan;${PLAN_GLSL}`,
  seep: "",
  object: /* glsl */ `
    float hT = 0.04 * step(0.0005, rest);
    vec2 pt = pkPlaneAt(rf, hT), tf = fract(pt + 1.5), tw = abs(tf - 0.5);
    float tm = min(min(tf.x, 1.0 - tf.x), min(tf.y, 1.0 - tf.y)), aT = fwidth(tm), aS = fwidth(m);
    vec3 topC = pkTile(pt, 1.0, 1.0, uPlan), sideC = pkTile(p, 0.0, tw.x > tw.y ? 0.69 : 0.45, uPlan);
    if (hT > 0.0 && m > 0.08 - aS && inPlan > 0.5 && pkPresent(p, uVin, uVout) > 0.5)
      col = mix(col, sideC, deco * smoothstep(0.08 - aS, 0.08 + aS, m));
    if (hT > 0.0 && tm > 0.08 - aT && max(abs(pt.x), abs(pt.y)) < 1.5 && pkPresent(pt, uVin, uVout) > 0.5) {
      col = mix(col, topC, deco * smoothstep(0.08 - aT, 0.08 + aT, tm));
      zHit = dot(vec3(pt.x, hT, pt.y) - uCam, uF);
    }
`,
  alive: "",
};

/**
 * At rest, a cell is lit as the cube's canvas lights it (renderers/cubeScene's cells, in the cube's units: the voxels'
 * tones by face, ambient occlusion, rim, the accent cell's light and the fog, the era's tint and edge), so the hand-off
 * cannot be seen; laid flat, it is the floor's tile (`pkTile`, tinted as the floor's is) with the floor's text safety
 * and vignette, so its landing cannot be seen either. Between, it quiets under text as the voxels do, coming in from
 * none at the hand-off; on phones, also part way under the hero's type (`uHero`) as that scrolls over it, gone again
 * by its landing (the floor does not quiet under the hero).
 */
const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN, vW, vEra; in vec2 vUv; in float vWire, vEm, vU;
out vec4 o;
${CAMERA_GLSL}
${SAFETY_GLSL}
${RAMP_GLSL}
${FACE_TONE}
uniform float uH, uLight, uFogStart, uEp, uCover, uPlan;
uniform vec2 uHero;
uniform vec3 uCamH, uAccPos, uTint;
const vec3 INK = ${v3(INK)}, ACC = ${v3(hexToRgb(BASE.accent))}, GROUND = ${v3(hexToRgb(BASE.ground))};
${PLAN_GLSL}
void main(){
  vec3 n = normalize(vN), w = vec3(vW.x, vW.y + ${(FLOOR / UNIT).toFixed(4)}, vW.z) * ${UNIT};
  vec2 dd = min(vUv, 1.0 - vUv), fw = fwidth(vUv);
  float e = min(dd.x, dd.y), ep = min(dd.x / fw.x, dd.y / fw.y) * uEp;
  float fill = smoothstep(0.45, 0.85, vU), m = smoothstep(0.55, 1.0, vU);
  float cut = 1.4 + fill * fill * 900.0, cover = vWire > 0.5 ? 1.0 - smoothstep(cut - 0.7, cut + 0.7, ep) : 1.0;
  if (cover < mix(0.5, 0.004, uCover)) discard;
  float L = mix(0.55, 1.0, uLight);
  float tone = pkFaceTone(n), lam = (tone - 0.15) / 0.85;
  vec3 base = mix(INK * 0.93, vEra, ${REST_TINT});
  vec3 col = base * tone * mix(0.72, 1.0, smoothstep(-1.7, 1.7, w.y)) * (0.86 + 0.14 * smoothstep(0.0, 0.16, e)) * L;
  col += INK * pow(1.0 - max(dot(n, normalize(uCamH - w)), 0.0), 3.0) * 0.16 * L;
  col += base * max(-n.y, 0.0) * 0.10;
  vec3 toA = uAccPos - w;
  col += ACC * max(dot(n, normalize(toA)), 0.0) * 1.5 / (1.0 + dot(toA, toA) * 1.1) * (1.0 - vEm);
  if (vEm > 0.5) col = ACC * (0.72 + 0.5 * lam) * (0.9 + 0.1 * L);
  col += INK * (1.0 - smoothstep(1.0, 2.2, ep)) * 0.10 * step(0.5, n.y);
  col = mix(col, vEra * (0.75 + 0.25 * lam) * L, (1.0 - smoothstep(1.2, 2.6, ep)) * 0.9 * (1.0 - vEm));
  if (vWire > 0.5) col = mix(INK * 0.34, col, fill);
  col = mix(col, GROUND, 1.0 - exp(-max(length(uCamH - w) - uFogStart, 0.0) * 0.06));
  col = mix(col, pkTile(vW.xz, step(0.5, n.y), abs(n.x) > abs(n.z) ? 0.69 : 0.45, uPlan), m);
  vec2 fc = gl_FragCoord.xy;
  float lite, ts = pkTextSide(fc), ut = pkUnderText(fc);
  vec3 ground = pkGroundAt(fc, 0.0, lite) + uTint * (1.0 - lite);
  col = mix(ground, col, mix(1.0, uLight, m));
  float hero = 0.6 * pkBand(uRes.y - fc.y, uHero) * step(uSafe.z, 0.0) * (1.0 - m);
  col = mix(col, ground, min(1.0, uH * 5.0) * max(mix(max(0.82 * ts, 0.93 * ut), 1.0 - (1.0 - uSafe.z * ts) * (1.0 - 0.9 * ut), m), hero));
  vec2 nd = fc / uRes * 2.0 - 1.0;
  o = vec4(col * (1.0 - 0.22 * dot(nd * 0.62, nd * 0.62) * (1.0 - lite) * m), mix(1.0, cover, uCover));
}`;

const UNIFORMS = [
  "uCam", "uR", "uU", "uF", "uShift", "uRes", "uSafe", "uText", "uPx", "uBand", "uRamp",
  "uH", "uLight", "uFogStart", "uEp", "uCover", "uHero", "uCamH", "uAccPos", "uTint", "uPlan",
] as const;

/** Where the page is, for the fold: what the floor and the camera take from it, and the fold's `h` (-1: not drawn). */
export interface FoldState {
  /** The floor's light under the hero: it comes up as the cube's canvas lets go of its own. */
  light: number;
  /** The bare floor's object's arrival before Work (its tiles land as the columns do) and after it (they rise again). */
  vin0: number;
  vin10: number;
  /** How much of the pointer's turn the camera takes: none until the cube has left the cube's canvas. */
  par: number;
  /** The base camera's zoom: standing back while it frames the whole cube. */
  zoom: number;
  h: number;
  /** The eased scroll has not caught up with the page's yet: the stage draws on. */
  easing: boolean;
  /** The cube's canvas's pixel ratio (scene/handoff `heroDpr`): the stage's while it draws the cube. */
  ratio: number;
}

/** What the fold is drawn with, from the director's frame. */
export interface FoldFrame {
  cam: Camera;
  view: View;
  f: StageFrame;
  safeX: number;
  text: readonly [number, number, number, number];
  band: readonly [number, number, number, number];
  ramp: number;
  light: number;
  /** The frame is multisampled: a wire's edge is its coverage (alpha to coverage), not a cut through every sample. */
  cover: boolean;
  /** How much of its era's colour the plan keeps (`PLAN`'s `uPlan`, the bare floor's): a landed strip matches its tile. */
  plan: number;
  /** Below 900 px, how far the canvas's top stands above the screen's (director `lift`): screen y is this much lower in it. */
  top: number;
}

export interface Fold {
  /** Reads the page: the hero's height and its run of text, Roles' top, and the last era's extent (its build's fall). */
  measure(sy: number, last: Extent): void;
  /**
   * The fold at scroll `sy` and viewport height `vh`; `still` under reduced motion (no fold, a cut). The fold, the camera
   * and the close follow the scroll eased (scene/handoff `heroScroll`), as the cube's canvas does, in step with it.
   */
  at(sy: number, vh: number, view: View, still: boolean): FoldState;
  draw(h: number, frame: FoldFrame): void;
  /** The fold's matter as the hook reads a hand-over's, while it is drawn. */
  pair(): { a: Vox[]; b: Vox[]; pairs: [number, number][]; h: number } | null;
  dispose(): void;
}

/** Links the fold's program and builds its buffers. Null when it fails or the context goes. */
export async function createFold(gl: WebGL2RenderingContext, signal?: AbortSignal): Promise<Fold | null> {
  const program = await linkProgram(gl, VERTEX, FRAGMENT, "era fold", signal);
  if (!program || gl.isContextLost()) return null;
  const at = uniformLocations(gl, program, UNIFORMS);
  const vao = gl.createVertexArray();
  const mesh = gl.createBuffer();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, unitCube(), gl.STATIC_DRAW);
  [3, 3, 2].forEach((size, i, all) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, UNIT_CUBE_STRIDE, all.slice(0, i).reduce((x, y) => x + y, 0) * 4);
  });
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(3 + i);
    gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
    gl.vertexAttribDivisor(3 + i, 1);
  }
  gl.bindVertexArray(null);

  const hero = document.getElementById("top");
  const roles = document.getElementById("roles");
  const closeSlot = document.querySelector<HTMLElement>("#work [data-slot='close']");
  let heroH = 0;
  let rolesTop = Infinity;
  /** Below 900 px, the middle of the close's slot (document px): the cube stands whole again as it reaches mid-screen. */
  let closeMid = Number.NaN;
  /** The hero's type (document px): on phones it scrolls over the cube as it is laid down. */
  let heroText = [0, 0];
  let scrolled = 0;
  let last: Extent = { top: 0, bot: 0 };
  let loaded = "";
  let pieces: ReturnType<typeof foldPieces> | null = null;
  let shown = -1;
  let first = true;
  const accent = cells.find((c) => c.accent)!;

  return {
    measure(sy, ext) {
      heroH = hero?.offsetHeight ?? 0;
      rolesTop = roles ? roles.getBoundingClientRect().top + sy : Infinity;
      const close = closeSlot?.getBoundingClientRect();
      closeMid = close && close.height > 0 ? close.top + sy + close.height / 2 : Number.NaN;
      last = ext;
      const text = [...(hero?.querySelectorAll("[data-hero-safe]") ?? [])].map((el) => el.getBoundingClientRect());
      heroText = text.length ? [text[0].top + sy, text[text.length - 1].bottom + sy] : [0, 0];
    },
    at(raw, vh, view, still) {
      const ratio = heroDpr(view.width);
      scrolled = raw;
      if (still) {
        // A cut: the cube's canvas shows the cube until under a tenth of the hero is left, then the plan's tiles.
        const gone = heroH <= 0 || raw / heroH > 0.9 ? 1 : 0;
        return { light: gone, vin0: gone, vin10: 1, par: 1, zoom: 1, h: (shown = -1), easing: false, ratio };
      }
      // The fold at a scroll: the same sum as CubeStage's progress, and the cube's own test (`handedAt`). Below 900 px the
      // cube stands in its slot, whose scale frames it whole: the camera does not stand back (scene/camera `poseCamera`).
      const [handoff, settled] = handoffSpan(view.width);
      const slotted = view.width < NARROW && !Number.isNaN(closeMid);
      const foldAt = (sy: number) => {
        const hp = heroH > 0 ? sy / heroH : 1;
        const handed = handedAt(hp, view.width);
        const laid = lin(handoff, settled, hp);
        // The close starts just after the last era's pieces have landed on the bare floor (its hand-over's end), and ends before
        // Roles' top reaches the cube's foot (a little under the plan's anchor on screen), over at least 0.6 of a screen.
        const from = fall(last, FLOOR_FALL, vh) + 0.03 * vh;
        const end = slotted ? closeMid : rolesTop + vh / 2 - (0.5 - view.shift[1] / 2) * vh - 0.15 * vh;
        const close = lin(from, Math.max(from + 0.6 * vh, end), sy + vh / 2);
        const h = handed && laid < 1 ? laid : close > 0 ? 1 - close : -1;
        const zoom = slotted ? 1 : HERO_ZOOM + (1 - HERO_ZOOM) * ss(0, 1, laid) * (1 - ss(0, 1, close));
        return { light: ss(0, handoff, hp), vin0: handed ? laid : 0, vin10: 1 - close, par: laid, zoom, h };
      };
      // Drawn on the eased scroll, the cube's canvas's; it is still easing only while that draws a different fold.
      const now = foldAt(heroScroll(raw, frameNow(), first ? 0 : vh));
      const end = foldAt(raw);
      first = false;
      shown = now.h;
      const easing = (Object.keys(now) as (keyof typeof now)[]).some((k) => now[k] !== end[k]);
      return { ...now, easing, ratio };
    },
    draw(h, { cam, view, f, safeX, text, band, ramp, light, cover, plan, top }) {
      const narrow = f.width / f.dpr < 900;
      const killed = chromeState.get().killed;
      const key = `${narrow}:${[...killed].join(",")}`;
      if (key !== loaded || !pieces) {
        pieces = foldPieces(narrow, killed);
        const data = new Float32Array(pieces.a.length * FLOATS);
        pieces.a.forEach((v, i) => {
          const s = pieces!.strips[i];
          const d = cellDelay(v.p[0], v.p[2]);
          const cell = cells.find((c) => c.index === s.index)!;
          data.set([...v.p, v.s[0], s.off, s.width, 0, 0, letGoAt(d), landAt(d), v.part === "wire" ? 1 : 0, cell === accent && v.part === "cell" ? 1 : 0, 0, ...(colours[cell.index] ?? INK.map((x) => x * 0.93))], i * FLOATS);
        });
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        loaded = key;
      }
      const { dpr, width, height } = f;
      // The accent cell's light comes down with it.
      const drop = ss(0, 0.55, lin(0, landAt(0), h)) * DROP * UNIT;
      const distance = Math.hypot(...cam.pos) * UNIT;
      gl.useProgram(program);
      gl.depthFunc(gl.LESS);
      gl.uniform3fv(at.uCam, cam.pos);
      gl.uniform3fv(at.uR, cam.r);
      gl.uniform3fv(at.uU, cam.u);
      gl.uniform3fv(at.uF, cam.f);
      gl.uniform2f(at.uShift, view.shift[0], view.shift[1]);
      gl.uniform2f(at.uRes, width, height);
      gl.uniform3f(at.uSafe, safeX * dpr, 70 * dpr, narrow ? 0 : 0.72);
      gl.uniform4f(at.uText, ...text);
      gl.uniform1f(at.uPx, dpr);
      gl.uniform4f(at.uBand, ...band);
      gl.uniform1f(at.uRamp, ramp);
      gl.uniform1f(at.uH, h);
      gl.uniform2f(at.uHero, (heroText[0] - scrolled + top) * dpr, (heroText[1] - scrolled + top) * dpr);
      gl.uniform1f(at.uLight, light);
      gl.uniform1f(at.uFogStart, distance + 1);
      // The cube's canvas measures its edges in its own device pixels.
      gl.uniform1f(at.uEp, heroDpr(width / dpr) / dpr);
      gl.uniform1f(at.uCover, cover ? 1 : 0);
      gl.uniform1f(at.uPlan, plan);
      gl.uniform3f(at.uCamH, cam.pos[0] * UNIT, cam.pos[1] * UNIT + FLOOR, cam.pos[2] * UNIT);
      gl.uniform3f(at.uAccPos, (accent.x - 1) * PITCH, (accent.y - 1) * PITCH - drop, (accent.z - 1) * PITCH);
      gl.uniform3f(at.uTint, 0, 0, 0);
      if (cover) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, pieces.a.length);
      gl.bindVertexArray(null);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.depthFunc(gl.ALWAYS);
    },
    pair: () => (shown >= 0 && pieces ? { a: pieces.a, b: pieces.b, pairs: pieces.pairs, h: shown } : null),
    dispose() {
      if (gl.isContextLost()) return;
      gl.deleteProgram(program);
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(mesh);
      gl.deleteBuffer(buffer);
    },
  };
}
