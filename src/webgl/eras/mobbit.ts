/**
 * 06 Mobbit: now serving (spec #28, 4.9). Loaded by the director when its section is near.
 *
 * - Seep: amber LEDs at the grid's crossings, lit in a chase toward the plan; a queue line taped along one grid row
 *   to the kiosk, its chevrons marching.
 * - Object: the nine squares are the tiles of a dot-matrix number board lying on the floor; the model's frame round
 *   it, ticket kiosk, row of seats and desk 3 land beside it (public/models/eras/mobbit.glb).
 * - Alive: the board's top row runs "NOW SERVING", its middle row calls the ticket (A, 2, 7) and its bottom row sends
 *   you to desk 3, from a 5 x 7 dot font in a small uniform table. The number advances with scroll, A 027 to A 031,
 *   and is called (the lamp blinks twice) each time; A 031 as the row enters.
 * - Pointer: LEDs near it brighten. Toy: "Take a ticket": the kiosk prints, and the board calls the new number.
 * - Voxels: nine display tiles (the orange one the call lamp), and the model cut into the body.
 */
import { site } from "@/content/site";
import { createTag } from "@/components/eras/props/tag";
import { glyph } from "@/components/eras/props/dotfont";
import { FIRST_TICKET, SERVING, ticketNumber } from "@/components/eras/toys/logic";
import { ERAS, type Rgb } from "@/theme/eras";
import { clamp01 } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModel, EraModule, EraPiece, Vox } from "./types";
import { createKit, planPieces, rgbs, toVox } from "./voxels";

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
const KG: Rgb = [0.4, 0.35, 0.27];

const HEAD = /* glsl */ `
uniform int uBoard[18];
uniform float uLamp, uCall, uPrint;
const vec3 AMB = vec3(${AMB}), KG = vec3(${KG});
float mbB(vec3 q, vec3 h){ vec3 d = abs(q) - h; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0); }
float mbD(vec3 q){
  if (pkPresent(q.xz, uVin, uVout) < 0.5) return 0.05;
  vec2 c = clamp(floor(q.xz + 1.5), 0.0, 2.0);
  float e = mbB(q - vec3(c.x - 1.0, 0.03, c.y - 1.0), vec3(0.43, 0.03, 0.43));
  if (c.x + 2.0 - c.y < 0.5) e = min(e, max(length(q.xz - vec2(-1.0, 1.0)) - 0.24, abs(q.y - 0.08) - 0.025));
  return e;
}
`;

/**
 * Under a run of text (phones) the floor goes back to the era's plain ground first: the orange era number on this
 * warm ground has the least room of any text on the page (5.1:1 at full tint), and the grid's lines took it under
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
 * The board: dark tiles, their dots lit from the table (the middle row brighter as it calls), the lamp; and the ticket
 * the model's kiosk prints, a box out of its slot. (No comments in the GLSL: they would ship.)
 */
const OBJECT = /* glsl */ `
    float pb = exp(-dot(p - uPtr.xy, p - uPtr.xy) / 0.9) * uPtr.z;
    vec3 i0 = (vec3(-1.5, 0.0, -1.5) - uCam) / rd, i1 = (vec3(1.5, 0.11, 1.5) - uCam) / rd, l3 = min(i0, i1), h3 = max(i0, i1);
    float tt = max(max(l3.x, max(l3.y, l3.z)), 0.0), tF = min(h3.x, min(h3.y, h3.z)), hit = 0.0;
    for (int i = 0; i < 24; i++) {
      if (rest < 0.0005 || tt > tF) break;
      float d = mbD(uCam + rd * tt);
      if (d < 0.0015) { hit = 1.0; break; }
      tt += clamp(d, 0.004, 0.09);
    }
    if (hit > 0.5) {
      vec3 hq = uCam + rd * tt; vec2 hp = hq.xz;
      const vec2 e = vec2(0.0015, -0.0015);
      vec3 n = normalize(e.xyy * mbD(hq + e.xyy) + e.yyx * mbD(hq + e.yyx) + e.yxy * mbD(hq + e.yxy) + e.xxx * mbD(hq + e.xxx));
      zHit = tt * dot(rd, uF);
      vec2 ci = floor(hp + 1.5), f = fract(hp + 1.5), l = f - 0.5;
      vec3 c = vec3(0.075, 0.06, 0.03);
      if (n.y > 0.7) {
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
      } else c = KG * (abs(n.x) > abs(n.z) ? 0.63 : 0.42);
      col = mix(col, c, deco);
    }
    vec3 to = uCam - vec3(2.0, 0.86 - 0.12 * uPrint, -0.63);
    vec3 tn = (-vec3(0.09, 0.12 * uPrint, 0.006) - to) / rd, tx = (vec3(0.09, 0.12 * uPrint, 0.006) - to) / rd, ta = min(tn, tx), tb = max(tn, tx);
    float tN = max(max(ta.x, ta.y), ta.z);
    if (uPrint > 0.01 && tN < min(min(tb.x, tb.y), tb.z) && tN * dot(rd, uF) < zHit + 0.02 && pkPresent(vec2(2.0, -1.0), uVin, uVout) > 0.5) col = mix(col, vec3(0.95, 0.93, 0.86), deco);
`;

/** Its object as voxels: the nine display tiles, and the model's frame, kiosk, seats and desk cut into the body. */
export function mobbitVoxels(narrow: boolean, cut?: readonly EraPiece[][]): { inn: Vox[] } {
  const kit = createKit(narrow, 2012);
  const fly = rgbs(palette.flight);
  const tiles = planPieces(kit, 0.86, 0.06, 0.03, () => [0.075, 0.06, 0.03], fly).map((v) => ({ ...v, part: "display tile" }));
  return { inn: [...tiles, ...(cut ? toVox(cut[0], kit, fly) : [])] };
}

/** The model's parts: the board's frame, the kiosk, the row of seats, desk 3. */
const DRAW = ["board frame", "kiosk", "seats", "desk"] as const;

/** Its model: what the mesh pass draws, and what is cut into pieces (types.ts `EraModel`). */
export const MODEL: EraModel = { name: "mobbit", draw: DRAW, cut: [{ parts: DRAW, count: [216, 54] }] };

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
    pose: { yaw: -20, pitch: 44, zoom: 1.02, tz: -0.2, tx: 1.11, ty: 0.47 },
    poseMobile: { yaw: -20, pitch: 44, zoom: 0.89, tz: -0.2, tx: 0.53, ty: 0.63 },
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
    model: MODEL,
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
