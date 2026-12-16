/**
 * 07 Leo Burnett: the product shot (spec #28, 4.10). Loaded by the director when its section is near.
 *
 * - Seep: studio light: two soft key pools on the floor (one follows the pointer, as a spotlight), the grid dimming
 *   under them, and a matte cyclorama tone toward the horizon.
 * - Object: the model's turntable (public/models/eras/leo-burnett.glb: a platter with its rim and ticks), the nine
 *   squares its segments; on it a generic trainer or, after the toy, a generic small car, both the model's, cut into
 *   the cubes they fly as.
 * - Alive: scroll turns the table, one turn over the section, only while no hand-over is in flight: at every let-go
 *   and landing it is at angle 0. Starburst stickers pop on as the morph becomes free (build 0.86), and off while the
 *   morph's cubes are in the air.
 * - Toy: "Next product" swaps trainer and car by a 1.2 s voxel morph (wall clock) on the same pool and program, never
 *   while a hand-over is in flight; pressed again, it runs back (each product's cells come and go on the mesh pass as
 *   a hand-over's would). Each cube flies in the colour of the piece it leaves. Reduced motion swaps the still at once.
 *   Below 900 px the toy sits right under the slot: the hand-over in lands as the slot comes wholly on screen
 *   (`landsInSlot`), and on the way in the morph is free from just past the landing, so a press shows its result at once.
 * - Voxels: nine graphite segments (the orange one orange), the turntable and the product, cut from the model.
 */
import { site } from "@/content/site";
import { put, createTag } from "@/components/eras/props/tag";
import { sticker } from "@/components/eras/props/stickers";
import { dur } from "@/motion/tokens";
import { ERAS } from "@/theme/eras";
import { ALIVE, cellDelay, landAt, letGoAt, lin, ss } from "./build";
import { NARROW, TANF, type Camera, type View } from "./camera";
import type { EraFactory, EraFrame, EraModel, EraModule, EraPiece, Vox } from "./types";
import { createKit, fillPair, planPieces, poolSeeds, rgbs, STRIDE, toVox } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:leo-burnett";

const palette = ERAS["leo-burnett"];
const TAU = Math.PI * 2;
/** The morph runs this long (wall-clock seconds). */
export const MORPH_SECONDS = 1.2;
/** The model turntable's top, and the segments' on it. */
const TABLE_TOP = 0.076;
const SEG_TOP = 0.086;
/** The still frame's turn. */
const STILL_ANGLE = Math.PI / 6;

/**
 * The table's angle at build `w` and section progress `progress`: one turn over the section, and exactly 0 (a whole
 * turn) once the build is below 0.86, so the table is square whenever a hand-over is in flight (they run below 0.72).
 */
export function tableAngle(w: number, progress: number): number {
  const turn = TAU * ss(0.1, 0.9, progress);
  const whole = turn > Math.PI ? TAU : 0;
  return (whole + (turn - whole) * ss(0.86, 0.98, w)) % TAU;
}

/** The build from which a morph may start and runs at its own pace, and the one by which it has finished (a hand-over starts at `ALIVE`). */
export const MORPH_FREE = 0.86;
const MORPH_DONE = 0.74;
/**
 * The same `early`: below 900 px on the way into the section, where the toy right under the slot is on screen a few
 * pixels of scroll after the hand-over in has landed (`landsInSlot`). Free from just past the landing; a morph under
 * way as the visitor scrolls back up has finished by the landing (as `MORPH_DONE`, over a shorter run of scroll).
 */
export const MORPH_FREE_EARLY = ALIVE + 0.01;
/** Below `MORPH_FREE` a morph under way hurries: what is left of it takes this long (wall-clock seconds) at most. */
const MORPH_HURRY = dur[3] / 1000;

/**
 * Steps the morph `x` (0 the trainer, 1 the car) toward `target` by `real` seconds at build `w`. It starts only while
 * the era is built (`MORPH_FREE`, or `MORPH_FREE_EARLY` when `early`). Under way as the build falls toward a hand-over,
 * it hurries, and what is left of it shrinks with the build, so it has finished by `MORPH_DONE` (`ALIVE` when early) as
 * the visitor scrolls on: it eases out, never snaps. Only a jump past the hand-over's start (`ALIVE`) can leave it to
 * finish at once.
 */
export function stepMorph(x: number, target: number, real: number, w: number, early = false): number {
  const [free, done] = early ? [MORPH_FREE_EARLY, ALIVE] : [MORPH_FREE, MORPH_DONE];
  if (x === target || ((x <= 0 || x >= 1) && w < free)) return x;
  if (w <= ALIVE) return target;
  const d = Math.sign(target - x);
  const next = x + d * Math.min(Math.abs(target - x), real / (w < free ? MORPH_HURRY : MORPH_SECONDS));
  const room = lin(done, free, w);
  return Math.abs(target - next) > room ? target - d * room : next;
}

/**
 * The turntable's platter as the mesh pass lights it (the model's #0e0e0e under the top face's tone, glsl/voxel), what
 * shows past a segment's edge: the segments' edges are smoothed toward it, so a tile meets the platter without steps.
 */
const PLATTER = 0.058;
/** The rim's outer radius (the model's), where the table stands on the floor, and a point just inside its outer edge. */
const RIM = 2.3;
const RIM_EDGE = 2.28;

const HEAD = /* glsl */ `
uniform float uAng, uMorph;
const vec3 YEL = vec3(1.0, 0.902, 0.0), CYC = vec3(0.115, 0.113, 0.11), PLATTER = vec3(${PLATTER});
float pkShadowAt(vec2 l, vec2 ax){ vec2 q = abs(l) / ax; q *= q; return 1.0 - smoothstep(0.85, 1.2, sqrt(sqrt(dot(q, q)))); }
`;

/**
 * Two key pools on the floor (one follows the pointer), the grid dimming under them, and the floor going to a matte
 * studio cyclorama toward the horizon. On a light ground the pools are near-white, not yellow on yellow. Where the
 * table stands, the floor round its rim is shaded: a soft ring, and a tight dark line at its foot, present where both
 * the rim's outer edge on its ray (the mesh is cut cell by cell at each point) and the floor's own cell are, so the
 * shade comes and goes with the matter and ends where a cut rim ends. Gated by the rim's cell at 2.2 alone, it ran on
 * out of the cut edge mid hand-over: past the rim's outer edge where a cell line crosses the rim, and along the ray
 * over the floor cell the rim had left. (No comments in the GLSL: they would ship.)
 */
const SEEP = /* glsl */ `
    vec2 ka = p - vec2(-2.4, -1.4), kb = p - mix(vec2(2.6, 1.8), uPtr.xy, uPtr.z);
    float key = min(exp(-dot(ka, ka) / 6.0) + exp(-dot(kb, kb) / 3.5), 1.0);
    pkPaint(mix(CYC, vec3(0.25, 0.24, 0.225), key), key * 0.85 * seep * deco * flr * dark);
    pkPaint(vec3(1.0, 0.99, 0.94), key * 0.25 * seep * deco * flr * lite);
    col += YEL * 0.05 * seep * exp(-r2 / 40.0) * dark * deco * flr;
    float cy = max(smoothstep(7.0, 22.0, vd) * flr, above);
    pkPaint(CYC * (1.0 + 0.5 * smoothstep(30.0, 6.0, vd) * flr), cy * seep * (1.0 - 0.6 * textSide) * (1.0 - 0.8 * under) * dark);
    float foot = max(r - ${RIM}, 0.0);
    if (foot < 1.4 && rest > 0.0005) pkPaint(vec3(0.0), (0.22 * exp(-foot * foot / 0.18) + 0.3 * exp(-foot / 0.04)) * pkPresent(p * (${RIM_EDGE} / max(r, ${RIM_EDGE})), uVin, uVout) * pkPresent(p, uVin, uVout) * deco * flr);
`;

/**
 * On the model's turntable, its nine segments: thin graphite tiles (the plan's pieces, the orange one orange) that turn
 * with it, lit by the key that follows the pointer, their edges smoothed into the platter past them (the depth stays
 * the hard footprint's). Worked out only on the table (the segments' corners lie within 2.05 of its centre), so the
 * rest of the floor pays nothing for them. Under the product, in the table's own coordinates so it turns with it, a soft contact shadow:
 * the trainer's or the car's, each present with its product's own cells (the morph's gates, `meshGate`), so it leaves
 * and lands with them. (No comments in the GLSL: they would ship.)
 */
const OBJECT = /* glsl */ `
    vec2 wp = pkPlaneAt(rf, ${TABLE_TOP});
    if (rest > 0.0005 && dot(wp, wp) < 4.6) {
      mat2 turn = rot2(uAng);
      vec2 tp = pkPlaneAt(rf, ${SEG_TOP}), tl = turn * tp, sf = fract(tl + 1.5) - 0.5, wl = turn * wp, wf = fract(wl + 1.5) - 0.5;
      float eT = max(max(abs(tl.x), abs(tl.y)) - 1.5, max(abs(sf.x), abs(sf.y)) - 0.43);
      float eS = max(max(abs(wl.x), abs(wl.y)) - 1.5, max(abs(wf.x), abs(wf.y)) - 0.43);
      float onTop = step(eT, 0.0) * pkPresent(tp, uVin, uVout);
      float onSide = (1.0 - onTop) * step(eS, 0.0) * pkPresent(wp, uVin, uVout);
      if (onTop + onSide > 0.5) {
        vec2 lp = onTop > 0.5 ? tl : wl, sc = floor(lp + 1.5);
        vec3 c = mix(vec3(0.14, 0.14, 0.15), ACC, step(sc.x, 0.5) * step(1.5, sc.y));
        c *= 1.0 - 0.55 * max(pkShadowAt(lp, vec2(1.3, 0.48)) * pkPresent(tp, uVin, max(uVout, uMorph)), pkShadowAt(lp, vec2(1.45, 0.6)) * pkPresent(tp, min(uVin, uMorph), uVout));
        vec2 kq = tp - mix(vec2(2.8, 1.6), uPtr.xy, uPtr.z), gv = abs(fract(tl * 5.0) - 0.5);
        vec3 top = c * (0.95 + 0.3 * exp(-dot(kq, kq) / 4.0)) * (1.0 - 0.1 * aa(0.5 - max(gv.x, gv.y) - 0.04, px * 5.0));
        vec3 side = mix(PLATTER, c * 0.5, aa(eS + px, px));
        col = mix(col, mix(side, top, onTop * aa(eT + px, px)), deco);
        zHit = onTop > 0.5 ? dot(vec3(tp.x, ${SEG_TOP}, tp.y) - uCam, uF) : dot(vec3(wp.x, ${TABLE_TOP}, wp.y) - uCam, uF);
      }
    }
`;

/** Splits the largest pieces in two along their longest side until there are `n`: still cut from the same product. */
/** The model's parts the mesh pass draws, in this order: the turntable, the trainer, the car and its wheels. */
const DRAW = ["turntable", "trainer", "car", "wheel fl", "wheel fr", "wheel rl", "wheel rr"] as const;

/**
 * Its two objects (the trainer on the table, the car on it): the nine segments, and, with the model cut, the turntable
 * and the product, the same number of pieces either way (144, or 28 below 900 px), so the morph flies every piece of
 * one into a piece of the other and every hand-over cube lands as a piece of the table or the product. Product pieces
 * come after the turntable's, in angle order.
 */
export function leoBurnettVoxels(narrow: boolean, cut?: readonly EraPiece[][]): [Vox[], Vox[]] {
  const kit = createKit(narrow, 2010);
  const fly = rgbs(palette.flight);
  const segs = planPieces(kit, 0.86, SEG_TOP - TABLE_TOP, (SEG_TOP + TABLE_TOP) / 2, () => [0.17, 0.17, 0.18], fly).map((x) => ({ ...x, part: "table segment" }));
  if (!cut) return [segs, segs];
  const angle = (x: Vox) => Math.atan2(x.p[2], x.p[0]);
  const table = toVox(cut[0], kit, fly);
  return [cut[1], cut[2]].map((product) => [...segs, ...table, ...toVox(product, kit, fly).sort((a, b) => angle(a) - angle(b))]) as [Vox[], Vox[]];
}

/** Its model: what the mesh pass draws, and what is cut into pieces (types.ts `EraModel`). */
export const MODEL: EraModel = {
  name: "leo-burnett",
  draw: DRAW,
  cut: [
    { parts: ["turntable"], count: [72, 26] },
    { parts: ["trainer"], count: [144, 28] },
    { parts: ["car", "wheel fl", "wheel fr", "wheel rl", "wheel rr"], count: [144, 28] },
  ],
};

/**
 * Where the stickers stand (world x, y, z): "New!" high behind the table, "Now!" low on the floor in front of it, at its
 * left, both clear of the product and right of the title's band (which scrolls past them). Below 900 px (the mobile pose,
 * the object in its slot) "New!" stands lower, so it is still below the header when the era's section reaches the top.
 */
const STICKERS = {
  wide: [
    [2.4, 1.6, -2.2],
    [-2.0, 0.45, 2.9],
  ],
  narrow: [
    [2.8, 0.8, -1.6],
    [-2.0, 0.45, 2.9],
  ],
} as const;
/** The products' boxes on the table (half length, half width, top), for the tag to stay clear of. */
const PRODUCTS = [
  [1.25, 0.42, 1.0],
  [1.42, 0.56, 1.05],
] as const;

/**
 * How much of the stickers shows at morph `x`: none while the product's cubes are in the air (they pop off as the first
 * cubes let go, and back on as the last land), so a sticker never sits in front of a flying cube.
 */
export const stickerShow = (x: number) => 1 - ss(0, 0.08, Math.min(x, 1 - x));

/** `project` (camera.ts) into one point reused, so placing the props each frame allocates nothing. */
const S = { x: 0, y: 0, s: 0 };
export function toScreen(cam: Camera, view: View, x: number, y: number, z: number): { readonly x: number; readonly y: number; readonly s: number } {
  const vx = x - cam.pos[0];
  const vy = y - cam.pos[1];
  const vz = z - cam.pos[2];
  const zc = vx * cam.f[0] + vy * cam.f[1] + vz * cam.f[2];
  S.x = (((vx * cam.r[0] + vz * cam.r[2]) / (zc * TANF * (view.width / view.height)) + view.shift[0]) * 0.5 + 0.5) * view.width;
  S.y = (1 - (((vx * cam.u[0] + vy * cam.u[1] + vz * cam.u[2]) / (zc * TANF) + view.shift[1]) * 0.5 + 0.5)) * view.height;
  S.s = view.height / 2 / (zc * TANF);
  return S;
}

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.leo;
  let angle = 0;
  // The toy may have been pressed before this module arrived: start from the button's state.
  let target = document.getElementById("toy-leo-burnett")?.dataset.state === "car" ? 1 : 0;
  let x = target;
  let takes = 1;
  let narrow = false;
  let stick = 0;
  const pair = new Float32Array(216 * STRIDE);
  const seeds = poolSeeds(216);
  const pose = new Float32Array(DRAW.length * 16);
  const gate = new Float32Array(DRAW.length * 2).map((_, i) => (i % 2 ? 0 : 1));
  // The morph's cubes, made once per cut: the product's pieces as they stand at angle 0, laid out in `base`, and turned
  // into `pair` only when the table has turned. Each flies in the colour of the piece it leaves (not the era's flight
  // palette, half of it near-black), one colour from let-go to landing: the product the morph started from, `leaving`
  // (0 the trainer, 1 the car), recoloured in place only as a morph starts from rest, never while cubes are in the air.
  const base = new Float32Array(216 * STRIDE);
  let made: { cut: readonly EraPiece[][]; narrow: boolean; a: Vox[]; b: Vox[] } | null = null;
  let count = 0;
  let turned = NaN;
  let leaving = x < 0.5 ? 0 : 1;
  let coloured = -1;
  const thrown = { data: pair, count: 0, h: 0 };

  const era: EraModule = {
    id: "leo-burnett",
    pose: { yaw: -30, pitch: 22, zoom: 0.97, tz: 0, tx: 0.73, ty: -0.1 },
    poseMobile: { yaw: -30, pitch: 28, zoom: 0.99, tz: 0, tx: 0.12, ty: -0.03 },
    landsInSlot: true,
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: "", take: "step(box, 1.5) * pkPresent(p, uVin, uVout)", accGlow: "1.0 - rest * 0.8" },
    uniforms: ["uAng", "uMorph"],
    get variant() {
      return x < 0.5 ? "" : ":car";
    },
    update(f: EraFrame) {
      narrow = f.narrow;
      const before = x;
      // Below 900 px on the way in (the section's top half under the centre), the toy is right under the slot.
      const early = f.narrow && f.progress < 0.5;
      x = f.still ? target : stepMorph(x, target, f.real, f.w, early);
      if ((before === 0 || before === 1) && x !== before) leaving = before;
      angle = f.still ? STILL_ANGLE : tableAngle(f.w, f.progress);
      // On with the toy: from the build at which a press shows its result at once.
      stick = f.still ? 1 : early ? lin(MORPH_FREE_EARLY, MORPH_FREE_EARLY + 0.04, f.w) : lin(MORPH_FREE, MORPH_FREE + 0.08, f.w);
      return (f.w > 0.002 && !f.still && f.quality > 0) || x !== before;
    },
    upload(gl, at) {
      gl.uniform1f(at.uAng, angle);
      gl.uniform1f(at.uMorph, x);
    },
    voxels: (n, cut) => ({ inn: leoBurnettVoxels(n, cut)[x < 0.5 ? 0 : 1] }),
    model: MODEL,
    meshPose() {
      // Everything turns with the table.
      const c = Math.cos(angle);
      const sn = Math.sin(angle);
      for (let i = 0; i < DRAW.length; i++) pose.set([c, 0, sn, 0, 0, 1, 0, 0, -sn, 0, c, 0, 0, 0, 0, 1], i * 16);
      return pose;
    },
    meshGate() {
      // Mid-morph, each cell shows the product leaving until it lets go and the one arriving once it has landed.
      gate.set([1, x], 2);
      for (let i = 2; i < DRAW.length; i++) gate.set([x, 0], i * 2);
      return gate;
    },
    toy(action) {
      target = action === "car" ? 1 : 0;
      takes++;
    },
    // Mid-morph the product's cubes fly from the trainer to the car (or back), turned with the table: a pair, at `h = x`.
    // The director hands over the model's cut every frame, so the cubes fly whether or not a hand-over has loaded it.
    burst(cut) {
      thrown.count = 0;
      if (x <= 0 || x >= 1 || !cut) return thrown;
      if (made?.cut !== cut || made.narrow !== narrow) {
        const [a, b] = leoBurnettVoxels(narrow, cut);
        const from = a.findIndex((v) => v.part === "trainer");
        const A = from < 0 ? [] : a.slice(from);
        const B = from < 0 ? [] : b.slice(from);
        made = { cut, narrow, a: A, b: B };
        count = fillPair(A, B, A.map((_, i) => [i, i] as [number, number]), seeds, base);
        pair.set(base.subarray(0, count * STRIDE));
        turned = 0;
        coloured = -1;
      }
      if (coloured !== leaving) {
        // Both flight colours (15, 18) the leaving piece's own: the trainer's (12) or the car's (21).
        const from = leaving ? 21 : 12;
        for (let k = 0; k < count; k++) {
          const o = k * STRIDE;
          for (let j = 0; j < 3; j++) base[o + 15 + j] = base[o + 18 + j] = pair[o + 15 + j] = pair[o + 18 + j] = base[o + from + j];
        }
        coloured = leaving;
      }
      if (angle !== turned) {
        turned = angle;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        for (let k = 0; k < count; k++) {
          const o = k * STRIDE;
          pair[o] = c * base[o] - s * base[o + 2];
          pair[o + 2] = s * base[o] + c * base[o + 2];
          pair[o + 6] = c * base[o + 6] - s * base[o + 8];
          pair[o + 8] = s * base[o + 6] + c * base[o + 8];
          // The cube's two times, from the cells it leaves and lands in as turned (`cubeTimes`), unless gated at a point.
          if (!made.a[k].at) pair[o + 28] = letGoAt(cellDelay(pair[o], pair[o + 2]));
          if (!made.b[k].at) pair[o + 29] = landAt(cellDelay(pair[o + 6], pair[o + 8]));
        }
      }
      thrown.count = count;
      thrown.h = x;
      return thrown;
    },
    debug: () => ({ morph: x, target, angle, product: x < 0.5 ? "trainer" : "car", stickers: stick, show: stickerShow(x) }),
    props(layer) {
      // A solid ink plate (at 72% over the yellow it was olive, the pink take on it 2.8:1; solid, 5.9:1), its readout in
      // yellow, its edge pink (the title band's).
      const tag = createTag(layer, palette.acc2, { bright: palette.tint, ground: palette.ink, solid: true });
      // Docked (a project's page), the layer is the scene's box, not the screen: the header is not over it, and the tag
      // is hidden on a phone by the window's width (the frame's `narrow` is the box's).
      const docked = !!layer.closest(".pk-dock");
      // The header's height, which a sticker never goes under: read once, then as the header resizes (no read per frame).
      const head = docked ? null : document.querySelector<HTMLElement>(".pk-header");
      let headerH = head?.offsetHeight ?? 0;
      const sized = head && typeof ResizeObserver === "function" ? new ResizeObserver(([e]) => (headerH = e.borderBoxSize[0].blockSize)) : null;
      if (head) sized?.observe(head);
      const small = docked ? matchMedia(`(max-width: ${NARROW - 0.02}px)`) : null;
      let dockedPhone = !!small?.matches;
      const resmall = (e: MediaQueryListEvent) => (dockedPhone = e.matches);
      small?.addEventListener("change", resmall);
      const stickers = copy.stickers.map((word, i) => {
        const node = document.createElement("div");
        node.className = "pk-sticker";
        // "New!" pink, "Now!" yellow, both in black ink: never black on the black rim.
        node.innerHTML = sticker(word, i ? palette.tint : palette.acc2, palette.ink);
        layer.append(node);
        return { node, art: node.firstElementChild as HTMLElement, size: -1, scale: -1 };
      });
      // The readout is written again only when its take or its angle has changed.
      let saidTake = -1;
      let saidDeg = -1;
      return {
        place(cam, view, f, alpha, clear) {
          const show = stickerShow(x);
          // The header's foot in the view: the screen's top stands `f.top` into the canvas on a phone (director, `lift`).
          const header = docked ? -Infinity : f.top + headerH + 6;
          const anchors = STICKERS[f.narrow ? "narrow" : "wide"];
          for (let i = 0; i < stickers.length; i++) {
            const st = stickers[i];
            const at = toScreen(cam, view, anchors[i][0], anchors[i][1], anchors[i][2]);
            const size = Math.round((i ? 0.8 : 0.95) * at.s * 10) / 10;
            const pop = ss(0, 1, lin(i * 0.25, 0.6 + i * 0.25, stick)) * show;
            const scale = Math.round(pop * (1 + 0.25 * Math.sin(Math.PI * pop)) * 1000) / 1000;
            if (size !== st.size) st.node.style.width = st.node.style.height = `${(st.size = size)}px`;
            if (scale !== st.scale) st.art.style.transform = `scale(${(st.scale = scale)}) rotate(${i ? 10 : -8}deg)`;
            // Held below the header, and gone by the time it has been held 32 px off its place.
            const top = at.y - size / 2;
            const held = Math.max(0, header - top);
            put(st.node, at.x - size / 2, top + held, alpha * (pop > 0 ? 1 : 0) * clear(at.y) * (1 - ss(0, 32, held)));
          }
          // The tag: never on a phone. While it cannot show, its readout is neither written nor measured.
          const a = f.narrow || dockedPhone ? 0 : alpha * f.stages[2];
          if (a < 0.004) {
            tag.hide();
            return;
          }
          const deg = Math.round((angle * 180) / Math.PI) % 360;
          if (deg !== saidDeg || takes !== saidTake) {
            saidDeg = deg;
            saidTake = takes;
            tag.set(copy.table.replace("{n}", String(takes).padStart(2, "0")).replace("{deg}", String(deg).padStart(3, "0")));
          }
          // Beside the rim at its rightmost on screen, clear of it, and never over the product.
          let rx = -Infinity;
          let ry = 0;
          for (let k = 0; k < 16; k++) {
            const a = (k * TAU) / 16;
            const q = toScreen(cam, view, RIM * Math.cos(a), 0.06, RIM * Math.sin(a));
            if (q.x > rx) {
              rx = q.x;
              ry = q.y;
            }
          }
          // Its width is read from the page only when the readout's count of letters changes (tag.ts): the take and the
          // angle are padded, so once. Docked, the box is clear of the rail, so it keeps only the narrow margin (as
          // `place` clamps it).
          const w = tag.width;
          const tx = Math.max(8, Math.min(rx + 16, view.width - w - (docked ? 10 : 64)));
          const ty = ry - 10;
          tag.place(tx, ty, overProduct(cam, view, tx, ty, w) ? 0 : a, view.width, docked);
        },
        hide() {
          for (const st of stickers) put(st.node, 0, 0, 0);
          tag.hide();
        },
        dispose() {
          sized?.disconnect();
          small?.removeEventListener("change", resmall);
          for (const st of stickers) st.node.remove();
          tag.dispose();
        },
      };
    },
  };

  /** Whether a tag at (tx, ty), `w` wide and 20 tall, would lie over the product's box on screen (both, mid-morph). */
  function overProduct(cam: Camera, view: View, tx: number, ty: number, w: number): boolean {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < 2; i++) {
      if ((i === 0 && x >= 1) || (i === 1 && x <= 0)) continue;
      const [hx, hz, top] = PRODUCTS[i];
      for (let k = 0; k < 8; k++) {
        const lx = k & 1 ? hx : -hx;
        const lz = k & 2 ? hz : -hz;
        const q = toScreen(cam, view, c * lx - s * lz, k & 4 ? top : TABLE_TOP, s * lx + c * lz);
        x0 = Math.min(x0, q.x);
        x1 = Math.max(x1, q.x);
        y0 = Math.min(y0, q.y);
        y1 = Math.max(y1, q.y);
      }
    }
    return tx < x1 + 8 && tx + w > x0 - 8 && ty < y1 + 8 && ty + 20 > y0 - 8;
  }
  return era;
};
