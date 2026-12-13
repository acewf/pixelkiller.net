/**
 * 07 Leo Burnett: the product shot (spec #28, 4.10). Loaded by the director when its section is near.
 *
 * - Seep: studio light: two soft key pools on the floor (one follows the pointer, as a spotlight), the grid dimming
 *   under them, and a matte cyclorama tone toward the horizon.
 * - Object: the nine squares are the segments of a round turntable (its rim and ticks drawn in the shader); a voxel
 *   product stands on it, a generic trainer or, after the toy, a generic small car. Both are lists of boxes
 *   (props/products.ts) from which the shader's distances (sphere-traced) and the cubes are both made, so they agree.
 * - Alive: scroll turns the table, one turn over the section, only while no hand-over is in flight: at every let-go
 *   and landing it is at angle 0. Starburst stickers pop on at build 0.85.
 * - Toy: "Next product" swaps trainer and car by a 1.2 s voxel morph (wall clock) on the same pool and program, never
 *   while a hand-over is in flight; pressed again, it runs back. Reduced motion swaps the still at once.
 * - Voxels: nine graphite segments (the orange one orange) and the product; spares park inside it.
 */
import { site } from "@/content/site";
import { put, createTag } from "@/components/eras/props/tag";
import { CAR, PAL, productAt, TRAINER, type Box } from "@/components/eras/props/products";
import { sticker } from "@/components/eras/props/stickers";
import { ERAS, type Rgb } from "@/theme/eras";
import { lin, ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModule, V3, Vox } from "./types";
import { createKit, fillPair, inCells, planPieces, poolSeeds, rgbs, STRIDE, strip, type VoxelKit } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:leo-burnett";

const palette = ERAS["leo-burnett"];
const TAU = Math.PI * 2;
/** The morph runs this long (wall-clock seconds). */
export const MORPH_SECONDS = 1.2;
/** The table's top, where a product stands. */
const TABLE = 0.08;
/** The still frame's turn. */
const STILL_ANGLE = Math.PI / 6;

/** The product as cubes: a grid `dx` across and `dy` tall, a cube wherever the product is, in the colour there. */
export function productCubes(kit: VoxelKit, boxes: readonly Box[], dx: number, dy: number, fly: readonly Rgb[]): Vox[] {
  const out: Vox[] = [];
  const lo = [0, 1, 4].map((k) => Math.min(...boxes.map((b) => b[k])));
  const hi = [2, 3, 5].map((k) => Math.max(...boxes.filter((b) => b[6] >= 0).map((b) => b[k])));
  const n = [0, 1, 2].map((k) => Math.round((hi[k] - lo[k]) / (k < 2 ? dx : dy)));
  const st = n.map((m, k) => (hi[k] - lo[k]) / m);
  for (let i = 0; i < n[0]; i++)
    for (let j = 0; j < n[1]; j++)
      for (let k = 0; k < n[2]; k++) {
        const at = [0, 1, 2].map((a) => lo[a] + ([i, j, k][a] + 0.5) * st[a]);
        const c = productAt(boxes, at[0], at[1], at[2]);
        if (c >= 0) out.push({ p: [at[0], TABLE + at[2], at[1]], s: [st[0], st[2], st[1]], c: PAL[c], f: kit.pick(fly) });
      }
  return out;
}

/**
 * The table's angle at build `w` and section progress `progress`: one turn over the section, and exactly 0 (a whole
 * turn) once the build is below 0.86, so the table is square whenever a hand-over is in flight (they run below 0.72).
 */
export function tableAngle(w: number, progress: number): number {
  const turn = TAU * ss(0.1, 0.9, progress);
  const whole = turn > Math.PI ? TAU : 0;
  return (whole + (turn - whole) * ss(0.86, 0.98, w)) % TAU;
}

/** Steps the morph `x` (0 the trainer, 1 the car) toward `target` by `real` seconds; it runs only while `free`. */
export function stepMorph(x: number, target: number, real: number, free: boolean): number {
  if (!free) return x > 0 && x < 1 ? target : x;
  return x + Math.sign(target - x) * Math.min(Math.abs(target - x), real / MORPH_SECONDS);
}

const ALL = [...TRAINER, ...CAR];
const NT = TRAINER.length;
const half = (b: Box) => [(b[2] - b[0]) / 2, (b[5] - b[4]) / 2, (b[3] - b[1]) / 2];

const HEAD = /* glsl */ `
uniform float uAng, uMorph, uRim;
const vec3 YEL = vec3(1.0, 0.902, 0.0), PNK = vec3(1.0, 0.36, 0.54), CYC = vec3(0.115, 0.113, 0.11);
const vec3 LBC[${ALL.length}] = vec3[](${ALL.map((b) => `vec3(${[(b[0] + b[2]) / 2, (b[4] + b[5]) / 2 + TABLE, (b[1] + b[3]) / 2].map((x) => +x.toFixed(4))})`)});
const vec4 LBH[${ALL.length}] = vec4[](${ALL.map((b) => `vec4(${[...half(b).map((x) => +x.toFixed(4)), b[6]]})`)});
const vec3 PAL[8] = vec3[](${PAL.map((c) => `vec3(${c})`)});
float lbB(vec3 q, vec3 h){ vec3 a = abs(q) - h; return length(max(a, 0.0)) + min(max(a.x, max(a.y, a.z)), 0.0); }
float lbS(vec3 l, int s, int e, out float c){
  float d = 9.0, u = 9.0; c = 0.0;
  for (int i = s; i < e; i++) { vec4 h = LBH[i]; float b = lbB(l - LBC[i], h.xyz); if (h.w < 0.0) u = min(u, b); else { d = min(d, b); if (b < 0.003) c = h.w; } }
  return max(d, -u);
}
float lbD(vec3 q, out float c){
  c = -2.0;
  float rl = length(q.xz), rim = max(abs(rl - 2.165) - 0.085, abs(q.y - 0.04) - 0.04);
  if (uVin < 1.0 || uVout > 0.0) { float ra = (floor(fract(atan(q.z, q.x) / TAU) * uRim) + 0.5) / uRim * TAU; if (pkPresent(2.165 * vec2(cos(ra), sin(ra)), uVin, uVout) < 0.5) rim = 9.0; }
  if (pkPresent(q.xz, uVin, uVout) < 0.5) return min(rim, 0.05);
  c = -1.0;
  vec2 lx = rot2(uAng) * q.xz, sc = clamp(floor(lx + 1.5), 0.0, 2.0);
  vec3 l = vec3(lx.x, q.y, lx.y);
  float d = lbB(l - vec3(sc.x - 1.0, ${TABLE / 2}, sc.y - 1.0), vec3(0.49, ${TABLE / 2}, 0.49)), k = 0.0;
  float pl = min(max(rl - 2.08, abs(q.y - 0.025) - 0.025), rim);
  if (pl < d) { d = pl; c = -2.0; }
  float t = rl > 1.6 ? rl - 1.55 : pkPresent(q.xz, 1.0, uMorph) > 0.5 ? lbS(l, 0, ${NT}, k) : pkPresent(q.xz, uMorph, 0.0) > 0.5 ? lbS(l, ${NT}, ${ALL.length}, k) : 9.0;
  if (t < d) c = k;
  return min(d, t);
}
`;

/**
 * Two key pools on the floor (one follows the pointer), the grid dimming under them, and the floor going to a matte
 * studio cyclorama toward the horizon. (No comments in the GLSL: they would ship.)
 */
const SEEP = /* glsl */ `
    vec2 ka = p - vec2(-2.4, -1.4), kb = p - mix(vec2(2.6, 1.8), uPtr.xy, uPtr.z);
    float key = min(exp(-dot(ka, ka) / 6.0) + exp(-dot(kb, kb) / 3.5), 1.0);
    pkPaint(mix(CYC, vec3(0.25, 0.24, 0.225), key), key * 0.85 * seep * deco * flr);
    col += YEL * 0.05 * seep * exp(-r2 / 40.0) * dark * deco * flr;
    float cy = max(smoothstep(7.0, 22.0, vd) * flr, above);
    pkPaint(CYC * (1.0 + 0.5 * smoothstep(30.0, 6.0, vd) * flr), cy * seep * (1.0 - 0.6 * textSide) * (1.0 - 0.8 * under));
`;

/**
 * The turntable: a graphite platter with a rim and ticks that turn with it, its nine segments, and the product on
 * them, sphere-traced as boxes with a voxel grid on their faces. Mid-morph each cell shows the product leaving until it
 * lets go and the one arriving once it has landed, as a hand-over does.
 */
const OBJECT = /* glsl */ `
    vec3 i0 = (vec3(-2.27, 0.0, -2.27) - uCam) / rd, i1 = (vec3(2.27, 1.1, 2.27) - uCam) / rd, l3 = min(i0, i1), h3 = max(i0, i1);
    float tt = max(max(l3.x, max(l3.y, l3.z)), 0.0), tF = min(h3.x, min(h3.y, h3.z)), cid = -1.0, hit = 0.0, k2, tl = (0.085 - uCam.y) / rd.y;
    if (sdSeg(vec2(0.0), (uCam + rd * tt).xz, (uCam + rd * tl).xz) > 1.6) tt = max(tt, tl);
    for (int i = 0; i < 80; i++) {
      if (rest < 0.0005 || tt > tF) break;
      float d = lbD(uCam + rd * tt, cid);
      if (d < 0.0015) { hit = 1.0; break; }
      tt += clamp(d, 0.003, 0.08);
    }
    if (hit > 0.5) {
      vec3 hq = uCam + rd * tt;
      const vec2 e = vec2(0.0015, -0.0015);
      vec3 n = normalize(e.xyy * lbD(hq + e.xyy, k2) + e.yyx * lbD(hq + e.yyx, k2) + e.yxy * lbD(hq + e.yxy, k2) + e.xxx * lbD(hq + e.xxx, k2));
      zHit = tt * dot(rd, uF);
      vec2 hl = rot2(uAng) * hq.xz, sc = floor(hl + 1.5), gv = abs(fract(hl * 5.0) - 0.5);
      float seg = step(cid, -0.5), rr = length(hl), ang = atan(hl.y, hl.x) / TAU;
      vec3 c = cid < -1.5 ? (rr > 2.08 ? vec3(0.2, 0.2, 0.21) : vec3(0.06)) : seg > 0.5 ? mix(vec3(0.17, 0.17, 0.18), ACC, step(sc.x, 0.5) * step(1.5, sc.y)) : PAL[int(cid)];
      c = mix(c, mix(YEL, PNK, step(abs(ang), 0.006)), aa(abs(fract(ang * 36.0 + 0.5) - 0.5) / 36.0 * TAU * rr - 0.014, px) * step(2.1, rr) * step(0.7, n.y));
      vec2 kq = hq.xz - mix(vec2(2.8, 1.6), uPtr.xy, uPtr.z);
      if (n.y > 0.7) {
        c *= (0.95 + 0.3 * exp(-dot(kq, kq) / 4.0)) * (1.0 - 0.14 * aa(0.5 - max(gv.x, gv.y) - 0.04, px * 5.0) * (1.0 - seg));
      } else {
        c *= abs(n.x) > abs(n.z) ? 0.66 : 0.44;
        c *= 1.0 - 0.12 * aa(abs(fract((hq.y - ${TABLE}) * 5.0) - 0.5) * 0.2 - 0.01, px) * (1.0 - seg);
      }
      col = mix(col, c, deco);
    }
`;

/** Splits the largest pieces in two along their longest side until there are `n`: still cut from the same product. */
function splitTo(cubes: Vox[], n: number): Vox[] {
  const out = [...cubes];
  while (out.length < n) {
    let at = 0;
    out.forEach((v, k) => {
      if (Math.max(...v.s) > Math.max(...out[at].s)) at = k;
    });
    const v = out[at];
    const ax = v.s.indexOf(Math.max(...v.s));
    const s: V3 = [...v.s];
    s[ax] /= 2;
    const half = (d: number): Vox => ({ ...v, s, p: v.p.map((x, i) => (i === ax ? x + d * s[ax] * 0.5 : x)) as V3 });
    out.splice(at, 1, half(-1), half(1));
  }
  return out;
}

const made = new Map<boolean, [Vox[], Vox[]]>();
/**
 * The object with each product, trainer then car, as the pool sees it, cut from its real parts and filling the pool
 * exactly: the nine segments, the table's raised rim in arcs (36, or 12 below 900 px), and the product in the same
 * number of pieces either way (144, or 34), so the morph flies every piece of one into a piece of the other and every
 * hand-over cube lands as a piece of the table or the product. Product pieces come after the rim, in angle order.
 */
export function leoBurnettVoxels(narrow: boolean): [Vox[], Vox[]] {
  let v = made.get(narrow);
  if (!v) {
    const kit = createKit(narrow, 2010);
    const fly = rgbs(palette.flight);
    const segs = planPieces(kit, 0.98, TABLE, TABLE / 2, () => [0.17, 0.17, 0.18], fly).map((x) => ({ ...x, part: "table segment", k: "slab" as const }));
    const [n, m] = narrow ? [34, 8] : [144, 36];
    const rim = Array.from({ length: m }, (_, i): Vox => {
      const a = ((i + 0.5) / m) * TAU;
      const w = (TAU * 2.165) / m;
      const p: V3 = [2.165 * Math.cos(a), 0.04, 2.165 * Math.sin(a)];
      return { p, s: [Math.max(0.17, w * Math.abs(Math.sin(a))), 0.08, Math.max(0.17, w * Math.abs(Math.cos(a)))], c: [0.2, 0.2, 0.21], f: kit.pick(fly), part: "table rim", k: "round", at: [p[0], p[2]] };
    });
    // The platter round the segments, inside the rim: on each side a cap, cut at the cell lines, inscribed in the circle.
    const platter = [0, 1, 2, 3].flatMap((side) =>
      strip(-1.38, 1.38, 1.5, 2.08, narrow ? 1 : 0.33, 1, false, (x0, x1, z0, z1): Vox => {
        const out = Math.sqrt(2.08 ** 2 - Math.max(z0 * z0, z1 * z1));
        const [u, w] = [(x0 + Math.min(x1, out)) / 2, (z0 + z1) / 2];
        const r = (side * Math.PI) / 2;
        const p: V3 = [u * Math.cos(r) - w * Math.sin(r), 0.025, u * Math.sin(r) + w * Math.cos(r)];
        const sz = [Math.min(x1, out) - x0, z1 - z0];
        return { p, s: side % 2 ? [sz[1], 0.05, sz[0]] : [sz[0], 0.05, sz[1]], c: [0.06, 0.06, 0.06], f: kit.pick(fly), part: "platter", k: "slab" };
      }),
    );
    const angle = (x: Vox) => Math.atan2(x.p[2], x.p[0]);
    v = [TRAINER, CAR].map((boxes, i) => {
      const [dx, dy] = narrow ? [[0.34, 0.2], [0.42, 0.28]][i] : [[0.2, 0.2], [0.24, 0.24]][i];
      let g = 1;
      let cut = inCells(productCubes(kit, boxes, dx, dy, fly));
      // Cut at the cell lines, a product may need a coarser grid to stay within its share of the pool.
      while (cut.length > n) cut = inCells(productCubes(kit, boxes, dx * (g *= 1.06), dy * g, fly));
      const cubes = splitTo(cut, n).map((x) => ({ ...x, part: i ? "car" : "trainer", k: "box" as const }));
      return [...segs, ...rim, ...platter, ...cubes.sort((a, b) => angle(a) - angle(b))];
    }) as [Vox[], Vox[]];
    made.set(narrow, v);
  }
  return v;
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

  const era: EraModule = {
    id: "leo-burnett",
    pose: { yaw: -30, pitch: 22, zoom: 1.22, tz: 0 },
    poseMobile: { yaw: -30, pitch: 28, zoom: 1.1, tz: 0 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: "", take: "step(box, 1.5) * pkPresent(p, uVin, uVout)", accGlow: "1.0 - rest * 0.8" },
    uniforms: ["uAng", "uMorph", "uRim"],
    get variant() {
      return x < 0.5 ? "" : ":car";
    },
    update(f: EraFrame) {
      narrow = f.narrow;
      const before = x;
      x = f.still ? target : stepMorph(x, target, f.real, f.w > 0.74);
      angle = f.still ? STILL_ANGLE : tableAngle(f.w, f.progress);
      stick = f.still ? 1 : lin(0.85, 0.93, f.w);
      return (f.w > 0.002 && !f.still && f.quality > 0) || x !== before;
    },
    upload(gl, at) {
      gl.uniform1f(at.uAng, angle);
      gl.uniform1f(at.uMorph, x);
      gl.uniform1f(at.uRim, narrow ? 8 : 36);
    },
    voxels: (n) => ({ inn: leoBurnettVoxels(n)[x < 0.5 ? 0 : 1] }),
    toy(action) {
      target = action === "car" ? 1 : 0;
      takes++;
    },
    // Mid-morph the product's cubes fly from the trainer to the car (or back), turned with the table: a pair, at `h = x`.
    burst() {
      if (x <= 0 || x >= 1) return { data: pair, count: 0 };
      const [a, b] = leoBurnettVoxels(narrow);
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const turn = (v: Vox): Vox => ({ ...v, p: [c * v.p[0] - s * v.p[2], v.p[1], s * v.p[0] + c * v.p[2]] });
      const from = a.findIndex((v) => v.part === "trainer");
      const A = a.slice(from).map(turn);
      fillPair(A, b.slice(from).map(turn), A.map((_, i) => [i, i] as [number, number]), seeds, pair);
      return { data: pair, count: A.length, h: x };
    },
    debug: () => ({ morph: x, target, angle, product: x < 0.5 ? "trainer" : "car", stickers: stick }),
    props(layer) {
      const tag = createTag(layer, palette.acc);
      const stickers = copy.stickers.map((word, i) => {
        const node = document.createElement("div");
        node.className = "pk-sticker";
        node.innerHTML = sticker(word, i ? palette.acc2 : palette.acc, i ? "#fff" : "#0d0d0d");
        layer.append(node);
        return node;
      });
      return {
        place(cam, view, f, alpha, clear) {
          const at = [project(cam, view, 1.9, 1.15, -1.7), project(cam, view, -2.3, 0.55, 0.4)];
          stickers.forEach((node, i) => {
            const size = (i ? 0.8 : 0.95) * at[i].s;
            const pop = ss(0, 1, lin(i * 0.25, 0.6 + i * 0.25, stick));
            node.style.width = node.style.height = `${size.toFixed(1)}px`;
            (node.firstElementChild as HTMLElement).style.transform = `scale(${(pop * (1 + 0.25 * Math.sin(Math.PI * pop))).toFixed(3)}) rotate(${i ? 10 : -8}deg)`;
            put(node, at[i].x - size / 2, at[i].y - size / 2, alpha * (pop > 0 ? 1 : 0) * clear(at[i].y));
          });
          const p = project(cam, view, 2.3, 0, 0.4);
          const deg = Math.round((angle * 180) / Math.PI) % 360;
          tag.set(copy.table.replace("{n}", String(takes).padStart(2, "0")).replace("{deg}", String(deg).padStart(3, "0")));
          tag.place(p.x + 12, p.y, alpha * f.stages[2] * (f.narrow ? 0 : 1), view.width, false);
        },
        hide() {
          for (const n of stickers) put(n, 0, 0, 0);
          tag.hide();
        },
        dispose() {
          for (const n of stickers) n.remove();
          tag.dispose();
        },
      };
    },
  };
  return era;
};
