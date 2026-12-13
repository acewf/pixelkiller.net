/**
 * 06 Mobbit: now serving (spec #28, 4.9). Loaded by the director when its section is near.
 *
 * - Seep: amber LEDs at the grid's crossings, lit in a chase toward the plan; a queue line taped along one grid row
 *   to the kiosk, its chevrons marching.
 * - Object: the nine squares are the tiles of a dot-matrix number board lying on the floor; a ticket kiosk and a row
 *   of six seats land beside it (boxes, sphere-traced).
 * - Alive: the board's top row runs "NOW SERVING", its middle row calls the ticket (A, 2, 7) and its bottom row sends
 *   you to desk 3, from a 5 x 7 dot font in a small uniform table. The number advances with scroll, A 027 to A 031,
 *   and is called (the lamp blinks twice) each time; A 031 as the row enters.
 * - Pointer: LEDs near it brighten. Toy: "Take a ticket": the kiosk prints, and the board calls the new number.
 * - Voxels: nine display tiles (the orange one the call lamp), the kiosk and the seats; spares park in the kiosk.
 */
import { site } from "@/content/site";
import { createTag } from "@/components/eras/props/tag";
import { glyph } from "@/components/eras/props/dotfont";
import { FIRST_TICKET, SERVING, ticketNumber } from "@/components/eras/toys/logic";
import { ERAS, type Rgb } from "@/theme/eras";
import { clamp01 } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModule, V3, Vox, VoxShape } from "./types";
import { body, createKit, planPieces, rgbs } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:mobbit";

const palette = ERAS.mobbit;

/** The number the board calls at section progress `progress`: A 027 to A 031, which it reaches as the row enters (`row`). */
export const servingAt = (progress: number, row: number) => SERVING + Math.min(4, Math.floor(4 * clamp01(progress / Math.max(0.05, row)) + 1e-9));

const MARQUEE = "NOW SERVING ";

/**
 * The board's nine tiles as dots, two words a tile (rows 0 to 3, then 4 to 6, five bits a row): the top row a window
 * on "NOW SERVING" at column `scroll`, the middle row the ticket (A and its last two digits), the bottom row the desk
 * (the orange tile is the lamp).
 */
export function boardBits(ticket: number, scroll: number): Int32Array {
  const out = new Int32Array(18);
  const strip = (col: number) => {
    const n = MARQUEE.length * 6;
    const c = ((col % n) + n) % n;
    const g = glyph(MARQUEE[Math.floor(c / 6)]);
    return c % 6 === 5 ? 0 : g.reduce((a, row, r) => a | (((row >> (4 - (c % 6))) & 1) << r), 0);
  };
  const digits = ticketNumber(ticket);
  const tiles: (number[] | null)[] = [
    ...[0, 1, 2].map((k) => Array.from({ length: 7 }, (_, r) => [0, 1, 2, 3, 4].reduce((a, c) => a | (((strip(scroll + k * 6 + c) >> r) & 1) << (4 - c)), 0))),
    glyph("A"),
    glyph(digits[1]),
    glyph(digits[2]),
    null,
    glyph(">"),
    glyph("3"),
  ];
  tiles.forEach((rows, t) => rows?.forEach((v, r) => (out[t * 2 + (r > 3 ? 1 : 0)] |= v << ((r % 4) * 5))));
  return out;
}

const AMB: Rgb = [1, 0.69, 0];
const KG: Rgb = [0.33, 0.41, 0.42];
const SEAT: Rgb = [0.184, 0.722, 0.651];
const CORAL: Rgb = [1, 0.54, 0.48];
const DESK: Rgb = [0.5, 0.55, 0.56];

const HEAD = /* glsl */ `
uniform int uBoard[18];
uniform float uLamp, uCall, uPrint;
const vec3 AMB = vec3(${AMB}), KG = vec3(${KG}), SEAT = vec3(${SEAT});
float mbB(vec3 q, vec3 h){ vec3 d = abs(q) - h; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0); }
float mbD(vec3 q, out float id){
  id = 1.0;
  if (pkPresent(q.xz, uVin, uVout) < 0.5) return 0.05;
  vec3 k = q - vec3(2.0, 0.0, -1.0);
  float d = min(mbB(k - vec3(0.0, 0.8, -0.1), vec3(0.3, 0.8, 0.2)), mbB(k - vec3(0.0, 0.5, 0.2), vec3(0.3, 0.5, 0.1)));
  d = min(d, min(mbB(q - vec3(2.4, 0.425, -2.6), vec3(0.5, 0.425, 0.3)), mbB(q - vec3(2.4, 0.98, -2.62), vec3(0.18, 0.13, 0.03))));
  vec3 s = vec3(q.x + 1.5 - 0.6 * clamp(floor((q.x + 1.8) / 0.6), 0.0, 5.0), q.y, q.z + 2.2);
  float e = min(mbB(s - vec3(0.0, 0.235, 0.04), vec3(0.25, 0.065, 0.21)), mbB(s - vec3(0.0, 0.41, -0.21), vec3(0.25, 0.24, 0.04)));
  if (e < d) id = 2.0;
  d = min(d, e);
  e = min(mbB(q - vec3(0.0, 0.135, -2.2), vec3(1.8, 0.035, 0.06)), mbB(vec3(abs(q.x) - 1.65, q.y - 0.05, q.z + 2.2), vec3(0.03, 0.05, 0.05)));
  if (e < d) id = 5.0;
  d = min(d, e);
  vec2 c = clamp(floor(q.xz + 1.5), 0.0, 2.0);
  e = mbB(q - vec3(c.x - 1.0, 0.03, c.y - 1.0), vec3(0.43, 0.03, 0.43));
  if (c.x + 2.0 - c.y < 0.5) e = min(e, max(length(q.xz - vec2(-1.0, 1.0)) - 0.24, abs(q.y - 0.08) - 0.025));
  if (e < d) id = 3.0;
  return min(d, e);
}
`;

/**
 * Under a run of text (phones) the floor goes back to the era's plain ground first: the orange era number on this
 * teal ground has the least room of any text on the page (5.1:1 at full tint), and the grid's lines took it under
 * 4.5. Then amber LEDs at the crossings, chasing toward the plan, brighter by the pointer; the queue line to the kiosk.
 */
const SEEP = /* glsl */ `
    pkPaint(ground + uTint * seep * dark, under * seep * 0.9);
    col += AMB * 0.06 * seep * exp(-r2 / 50.0) * dark * deco * flr;
    vec2 node = round(p - 0.5) + 0.5, dn = p - node; float nr = length(node);
    float reach = smoothstep(0.0, 0.4, seep * 22.0 - nr) * step(1.6, max(abs(node.x), abs(node.y)));
    float on = max(step(0.62, fract(nr * 0.45 + uTime * 0.9)), exp(-dot(node - uPtr.xy, node - uPtr.xy) / 2.0) * uPtr.z);
    float bd = deco * (1.0 - 0.85 * textSide) * (1.0 - under) * exp(-vd * 0.035) * flr * reach;
    pkPaint(mix(AMB * 0.2, mix(AMB, vec3(1.0, 0.92, 0.7), 0.3 * on), on), aa(max(abs(dn.x), abs(dn.y)) - 0.045, px) * bd);
    col += AMB * exp(-dot(dn, dn) / 0.02) * 0.4 * on * bd * dark;
    float qa = sdSeg(p, vec2(-5.5, 2.5), vec2(2.5, 2.5)), qb = sdSeg(p, vec2(2.5, 2.5), vec2(2.5, -0.55));
    float qs = qa < qb ? p.x + 5.5 : 10.5 - p.y, qd = min(qa, qb), qp = qa < qb ? p.y - 2.5 : p.x - 2.5;
    float chev = aa(abs(fract((qs + abs(qp) * 0.8) * 2.0 - uTime * 0.8) - 0.5) - 0.13, px * 2.0) * aa(qd - 0.055, px);
    pkPaint(AMB * 0.9, (aa(abs(qd - 0.08) - px * 0.7, px) * 0.8 + chev * 0.55) * step(qs, 11.1 * smoothstep(0.15, 0.5, seep)) * deco * (1.0 - under) * flr * exp(-vd * 0.03));
`;

/**
 * The board: dark tiles, their dots lit from the table (the middle row brighter as it calls), the lamp; then the kiosk
 * (a screen, a slot and its ticket, a button) and the seats, traced. (No comments in the GLSL: they would ship.)
 */
const OBJECT = /* glsl */ `
    float pb = exp(-dot(p - uPtr.xy, p - uPtr.xy) / 0.9) * uPtr.z;
    vec3 i0 = (vec3(-1.82, 0.0, -2.92) - uCam) / rd, i1 = (vec3(2.92, 1.61, 1.5) - uCam) / rd, l3 = min(i0, i1), h3 = max(i0, i1);
    float tt = max(max(l3.x, max(l3.y, l3.z)), 0.0), tF = min(h3.x, min(h3.y, h3.z)), id = 0.0, hit = 0.0, i2, tl = (0.11 - uCam.y) / rd.y;
    if ((uCam + rd * tl).z > -0.55) tt = max(tt, tl);
    for (int i = 0; i < 64; i++) {
      if (rest < 0.0005 || tt > tF) break;
      float d = mbD(uCam + rd * tt, id);
      if (d < 0.0015) { hit = 1.0; break; }
      tt += clamp(d, 0.004, 0.09);
    }
    if (hit > 0.5) {
      vec3 hq = uCam + rd * tt; vec2 hp = hq.xz;
      const vec2 e = vec2(0.0015, -0.0015);
      vec3 n = normalize(e.xyy * mbD(hq + e.xyy, i2) + e.yyx * mbD(hq + e.yyx, i2) + e.yxy * mbD(hq + e.yxy, i2) + e.xxx * mbD(hq + e.xxx, i2));
      zHit = tt * dot(rd, uF);
      float kio = step(id, 1.5) * step(-1.35, hp.y), fx = hp.x - 2.0, hy = hq.y;
      vec2 ci = floor(hp + 1.5), f = fract(hp + 1.5), l = f - 0.5;
      vec3 c = id < 1.5 ? KG : id < 2.5 ? mix(SEAT, vec3(1.0, 0.54, 0.48), step(abs(hp.x - 0.3), 0.3)) : id < 3.5 ? vec3(0.04, 0.065, 0.068) : vec3(0.5, 0.55, 0.56);
      if (id > 2.5 && id < 3.5 && n.y > 0.7) {
        vec2 dg = (l + vec2(0.2625, 0.3675)) / 0.105; ivec2 di = ivec2(floor(dg));
        if (ci.x + 2.0 - ci.y < 0.5) {
          float lr = length(l);
          c = mix(c, ACC * (0.3 + 0.7 * uLamp), aa(lr - 0.24, px)) + ACC * exp(-lr * lr / 0.05) * 0.5 * uLamp;
        } else if (di.x >= 0 && di.x < 5 && di.y >= 0 && di.y < 7) {
          int w = uBoard[(int(ci.y) * 3 + int(ci.x)) * 2 + (di.y > 3 ? 1 : 0)];
          float on = float((w >> ((di.y > 3 ? di.y - 4 : di.y) * 5 + 4 - di.x)) & 1);
          float dd = length(fract(dg) - 0.5) * 0.105, lit = on * (0.85 + 0.5 * step(0.5, ci.y) * step(ci.y, 1.5) * uCall) + pb * 0.5;
          c = mix(c, mix(AMB * (0.1 + 0.25 * pb), AMB * min(lit, 1.3), on), aa(dd - 0.036, px)) + AMB * exp(-dd * dd / 0.0025) * 0.3 * lit;
        }
        c = mix(c, KG * 1.4, aa(0.43 - max(abs(l.x), abs(l.y)) - 0.012, px));
      } else if (n.y > 0.7) {
        c *= 1.15;
        c = mix(c, AMB, aa(length(hp - vec2(2.0, -0.82)) - 0.07, px) * kio * step(hy, 1.05));
        c = mix(c, vec3(0.02), aa(abs(hp.y + 0.72) - 0.012, px) * step(abs(fx), 0.16) * kio * step(hy, 1.05));
      } else {
        c *= abs(n.x) > abs(n.z) ? 0.63 : 0.42;
        c = mix(c, AMB * (0.5 + 0.5 * step(0.5, hash(floor(vec2(hp.x, hy) * 18.0)))), aa(sdBox(vec2(hp.x - 2.4, hy - 0.98), vec2(0.15, 0.1)), px) * step(-2.6, hp.y) * step(hp.y, -2.5) * step(hy, 1.11) * step(0.86, hy));
        if (kio * step(abs(n.x), 0.5) > 0.5) {
          vec2 sg = vec2(fx, hy - 1.3) / 0.105;
          c = mix(c, mix(AMB * 0.14, AMB, step(0.6, hash(floor(sg * 2.0) + floor(uTime * 2.0))) * step(0.2, uLamp)), aa(sdBox(vec2(fx, hy - 1.3), vec2(0.21, 0.15)), px) * step(hp.y, -0.85));
          c = mix(c, vec3(0.02), aa(sdBox(vec2(fx, hy - 0.84), vec2(0.15, 0.018)), px) * step(-0.75, hp.y));
          c = mix(c, vec3(0.95, 0.93, 0.86), aa(sdBox(vec2(fx, hy - 0.84 + 0.12 * uPrint), vec2(0.09, 0.12 * uPrint)), px) * step(-0.75, hp.y));
        }
      }
      col = mix(col, c, deco);
    }
`;

/**
 * Its object as voxels, cut from its real parts and filling the pool exactly, so every cube that lands becomes a piece
 * of the waiting room and every cube that leaves was one: nine display tiles (slabs, the orange one the lamp), the
 * kiosk (a tall back, a lower ledge), six seats (cushion and back) on their bench beam and legs, and desk 3 with its
 * screen. 216 body pieces from 900 px up, 54 below.
 */
export function mobbitVoxels(narrow: boolean): { inn: Vox[] } {
  const kit = createKit(narrow, 2012);
  const fly = rgbs(palette.flight);
  const parts: Vox[] = [];
  const block = (part: string, k: VoxShape, c: Rgb, [x0, x1, y0, y1, z0, z1]: number[], [nx, ny, nz]: number[]) => {
    const s: V3 = [(x1 - x0) / nx, (y1 - y0) / ny, (z1 - z0) / nz];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) for (let m = 0; m < ny; m++) parts.push({ p: [x0 + (i + 0.5) * s[0], y0 + (m + 0.5) * s[1], z0 + (j + 0.5) * s[2]], s, c, f: kit.pick(fly), part, k });
  };
  const n = narrow;
  block("kiosk", "box", KG, [1.7, 2.3, 0, 1.6, -1.3, -0.9], n ? [2, 4, 1] : [3, 8, 2]);
  block("kiosk ledge", "box", KG, [1.7, 2.3, 0, 1, -0.9, -0.7], n ? [2, 3, 1] : [3, 6, 1]);
  block("bench beam", "rod", DESK, [-1.8, 1.8, 0.1, 0.17, -2.26, -2.14], n ? [6, 1, 1] : [12, 1, 1]);
  for (const x of [-1.65, 1.65]) block("bench leg", "rod", DESK, [x - 0.03, x + 0.03, 0, 0.1, -2.25, -2.15], [1, 1, 1]);
  for (let s = 0; s < 6; s++) {
    const x = -1.5 + 0.6 * s;
    const c: Rgb = s === 3 ? CORAL : SEAT;
    block("seat", "slab", c, [x - 0.25, x + 0.25, 0.17, 0.3, -2.37, -1.95], n ? [2, 1, 1] : [2, 1, 2]);
    block("seat back", "slab", c, [x - 0.25, x + 0.25, 0.17, 0.65, -2.45, -2.37], n ? [1, 1, 1] : [2, 3, 1]);
  }
  block("desk", "box", KG, [1.9, 2.9, 0, 0.85, -2.9, -2.3], n ? [3, 4, 1] : [5, 7, 2]);
  block("desk screen", "slab", KG, [2.22, 2.58, 0.85, 1.11, -2.65, -2.59], n ? [2, 1, 1] : [3, 2, 1]);
  const tiles = planPieces(kit, 0.86, 0.06, 0.03, () => [0.04, 0.065, 0.068], fly).map((v) => ({ ...v, part: "display tile", k: "slab" as const }));
  return { inn: [...tiles, ...body(kit, parts, () => [0, 0, 0], fly)] };
}

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.mobbit;
  const section = document.getElementById("era-mobbit");
  let serving = SERVING;
  let shown = SERVING;
  /** Wall-clock seconds since the board last called a number (it blinks twice), and since a ticket printed. */
  let call = 9;
  let print = 9;
  let taken = 0;
  let bits = boardBits(SERVING, 0);
  let lamp = 0;

  const era: EraModule = {
    id: "mobbit",
    pose: { yaw: -20, pitch: 44, zoom: 0.98, tz: -0.2 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: "", take: "step(box, 1.5) * pkPresent(p, uVin, uVout)", accGlow: "1.0 - rest * 0.7" },
    uniforms: ["uBoard", "uLamp", "uCall", "uPrint"],
    update(f: EraFrame) {
      let row = 0.6;
      const r = section?.querySelector(".pk-row");
      if (section && r) row = (r.getBoundingClientRect().top - section.getBoundingClientRect().top - innerHeight / 2) / section.offsetHeight;
      const next = f.still ? SERVING + 4 : servingAt(f.progress, row);
      if (next !== serving && !f.still && f.stages[2] > 0.5) call = 0;
      serving = next;
      call += f.real;
      print += f.real;
      // A ticket taken is called on the board for two seconds, then the board goes back to the queue.
      shown = print < 2.4 ? FIRST_TICKET + taken - 1 : serving;
      const blink = call < 1 || print < 1 ? Math.floor(Math.min(call, print) * 4) % 2 : 1;
      lamp = f.stages[2] * (f.still ? 1 : blink ? 0.55 : 1);
      bits = boardBits(shown, f.still ? 0 : Math.floor(f.time * 7));
      return (f.w > 0.002 && !f.still && f.quality > 0) || call < 1 || print < 2.4;
    },
    upload(gl, at) {
      gl.uniform1iv(at.uBoard, bits);
      gl.uniform1f(at.uLamp, lamp);
      gl.uniform1f(at.uCall, Math.max(0, 1 - Math.min(call, print)));
      gl.uniform1f(at.uPrint, Math.min(1, print / 0.6) * (print < 4 ? 1 : 0));
    },
    voxels: mobbitVoxels,
    toy(action) {
      if (action !== "ticket") return;
      taken++;
      print = 0;
    },
    debug: () => ({ serving, shown, taken, lamp }),
    props(layer) {
      const tag = createTag(layer, palette.acc);
      return {
        place(cam, view, f, alpha) {
          const p = project(cam, view, 1.5, 0, 0.6);
          tag.set(copy.board.replace("{n}", ticketNumber(shown)));
          const y = p.y + 8;
          tag.place(p.x + 14, y, alpha * f.stages[2] * (f.narrow ? 0 : 1), view.width, false);
        },
        hide: () => tag.hide(),
        dispose: () => tag.dispose(),
      };
    },
  };
  return era;
};
