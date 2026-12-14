/**
 * The Nutri-Ventures creatures (spec #28, 4.8): five original companions in a young kids' cartoon style. Small round
 * balls of fur, wider than tall, stub feet, a bulldog's face (jowls, an underbite, heavy brows, folded ears), large
 * eyes, one flat colour each and a top-knot of their own. No show's names, marks or characters.
 *
 * Every creature comes from one generator driven by `CRITTER_STYLE`, the restyle hook: a later pass against the
 * owner's reference edits this object (body outline, fur, face parts, colours, top-knots) and nothing else.
 * Plain SVG markup, placed by the era module in the era stage's props layer (aria-hidden).
 */

const TAU = Math.PI * 2;

export interface CritterSpec {
  /** The plan cell it lives in (0..2 across, 0..2 deep); the orange one lives in the orange cell. */
  cell: readonly [number, number];
  /** Fur, its shade (feet, ears, brows), and its light (the muzzle). */
  colour: string;
  shade: string;
  light: string;
  /** Its top-knot, by name in `CRITTER_STYLE.tops`. */
  top: string;
  /** Size against the others. */
  scale: number;
}

export const CRITTER_STYLE: {
  outline: string;
  stroke: number;
  body: { cx: number; cy: number; r: number; squash: number; tufts: number; fur: { top: number; side: number; low: number } };
  feet: { y: number; dx: number; rx: number; ry: number };
  ears: readonly string[];
  face: {
    muzzle: string;
    nose: string;
    teeth: string;
    eyes: { y: number; dx: number; r: number; pupil: number; glint: number };
    brows: string;
    happy: string;
    cheeks: { y: number; dx: number; r: number; colour: string };
    paper: string;
  };
  tops: Record<string, string>;
  critters: readonly CritterSpec[];
} = {
  /** The outline every part is drawn with. */
  outline: "#1b1f3b",
  stroke: 3.2,
  /** The body: a ball of fur round (cx, cy), `r` across, a little squat (`squash`), with `tufts` tufts. */
  body: { cx: 60, cy: 74, r: 44, squash: 0.94, tufts: 20, fur: { top: 10, side: 7, low: 2.5 } },
  feet: { y: 122, dx: 18, rx: 13, ry: 6.5 },
  ears: ["M24 50Q10 30 30 30Q38 38 34 48Z", "M96 50Q110 30 90 30Q82 38 86 48Z"],
  face: {
    /** The jowls and the underbite: a muzzle in the light colour, a nose, two teeth. */
    muzzle: "M30 88Q32 106 47 106Q57 106 60 97Q63 106 73 106Q88 106 90 88Q76 80 60 84Q44 80 30 88Z",
    nose: "M52 77Q60 73 68 77Q67 86 60 87Q53 86 52 77Z",
    teeth: "M49 105v-6.5h5.5v6.5M65.5 105v-6.5h5.5v6.5",
    eyes: { y: 61, dx: 17, r: 12.5, pupil: 5.6, glint: 1.8 },
    brows: "M29 49Q41 41 55 50M65 50Q79 41 91 49",
    /** Happy eyes, shut, when they jump. */
    happy: "M33 65Q43 52 53 65M67 65Q77 52 87 65",
    cheeks: { y: 80, dx: 33, r: 4.5, colour: "#ff9aa8" },
    paper: "#fffdf6",
  },
  /** Top-knots, each a few SVG elements (`var(--c)` is the creature's colour). */
  tops: {
    leaf: `<path d="M60 26Q50 8 64 0Q76 12 60 26Z" fill="#4fb36a"/><path d="M60 26Q61 14 64 4" fill="none"/>`,
    twin: `<path d="M60 27Q42 24 40 8Q56 8 60 27Z" fill="#4fb36a"/><path d="M60 27Q78 24 80 8Q64 8 60 27Z" fill="#8ed15a"/>`,
    bud: `<path d="M60 28V12" fill="none"/><circle cx="60" cy="9" r="7" fill="#e8452c"/>`,
    curl: `<path d="M60 28Q58 10 70 8Q80 8 78 17Q76 23 70 19" fill="none" stroke-width="4"/>`,
    tuft: `<path d="M48 28Q46 10 54 6Q56 16 60 4Q64 16 68 7Q74 14 72 28Z" fill="var(--c)"/>`,
  },
  /** The five, back row first so the front ones overlap them. */
  critters: [
    { cell: [0, 0], colour: "#f0679b", shade: "#c7417a", light: "#ffc2d6", top: "curl", scale: 0.92 },
    { cell: [2, 0], colour: "#4fb36a", shade: "#2f8a4c", light: "#bfeab0", top: "twin", scale: 0.9 },
    { cell: [1, 1], colour: "#ffc23d", shade: "#e09a12", light: "#fff0b8", top: "leaf", scale: 1.08 },
    { cell: [2, 2], colour: "#2fb7c4", shade: "#1b8d9c", light: "#b9eef0", top: "bud", scale: 0.98 },
    // The orange one, in the orange cell.
    { cell: [0, 2], colour: "#ff5b37", shade: "#d63a17", light: "#ffc8a8", top: "tuft", scale: 1 },
  ],
};

/** The body's outline: a ball of fur, its tufts longest on top, shortest underneath. */
export function furPath(): string {
  const { cx, cy, r, squash, tufts, fur } = CRITTER_STYLE.body;
  let d = "";
  for (let i = 0; i <= tufts; i++) {
    const a = -Math.PI / 2 + (i / tufts) * TAU;
    const amp = Math.sin(a) > 0.5 ? fur.low : Math.sin(a) < -0.7 ? fur.top : fur.side;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r * squash;
    if (!i) {
      d += `M${x.toFixed(1)} ${y.toFixed(1)}`;
      continue;
    }
    const am = a - (TAU / tufts) * 0.32;
    d += `Q${(cx + Math.cos(am) * (r + amp)).toFixed(1)} ${(cy + Math.sin(am) * (r + amp) * squash).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

/** One creature as SVG, 120 x 132, its feet on the bottom edge. `.pk-critter__pupils` follow the pointer. */
export function critterSvg(spec: CritterSpec, i: number): string {
  const { outline, stroke, feet, ears, face, tops } = CRITTER_STYLE;
  const { eyes, cheeks, paper } = face;
  const pair = (dx: number, make: (x: number) => string) => make(60 - dx) + make(60 + dx);
  return `<svg viewBox="0 0 120 132" aria-hidden="true" style="--c:${spec.colour};--i:${i}"><g stroke="${outline}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round">
${pair(feet.dx, (x) => `<ellipse cx="${x}" cy="${feet.y}" rx="${feet.rx}" ry="${feet.ry}" fill="${spec.shade}"/>`)}
${ears.map((d) => `<path d="${d}" fill="${spec.shade}"/>`).join("")}
${tops[spec.top] ?? ""}
<path d="${furPath()}" fill="${spec.colour}"/>
<path d="${face.muzzle}" fill="${spec.light}"/>
<path d="${face.nose}" fill="${outline}"/><path d="M60 87V97" fill="none"/>
<path d="${face.teeth}" fill="${paper}" stroke-width="2.4"/>
<g class="pk-critter__eyes">${pair(eyes.dx, (x) => `<circle cx="${x}" cy="${eyes.y}" r="${eyes.r}" fill="${paper}"/>`)}</g>
<g class="pk-critter__pupils" stroke="none">${pair(eyes.dx, (x) => `<circle cx="${x}" cy="${eyes.y + 1}" r="${eyes.pupil}" fill="${outline}"/><circle cx="${x + 2}" cy="${eyes.y - 1}" r="${eyes.glint}" fill="#fff"/>`)}</g>
<g stroke="none" fill="${spec.colour}">${pair(eyes.dx, (x) => `<rect class="pk-critter__lid transform-fill origin-[50%_0]" x="${x - 14}" y="${eyes.y - 14}" width="28" height="27" rx="12"/>`)}</g>
<path class="pk-critter__happy hidden" d="${face.happy}" fill="none" stroke-width="3.6"/>
<path d="${face.brows}" fill="none" stroke="${spec.shade}" stroke-width="5.5"/>
${pair(cheeks.dx, (x) => `<circle cx="${x}" cy="${cheeks.y}" r="${cheeks.r}" fill="${cheeks.colour}" stroke="none" opacity=".7"/>`)}
</g></svg>`;
}

export interface Critter {
  spec: CritterSpec;
  node: HTMLElement;
  svg: SVGSVGElement;
  pupils: SVGGElement;
}

/** The five creatures as nodes in the props layer, hidden until placed. */
export function createCritters(layer: HTMLElement): Critter[] {
  return CRITTER_STYLE.critters.map((spec, i) => {
    const node = document.createElement("div");
    node.className = "pk-critter overflow-hidden";
    node.innerHTML = critterSvg(spec, i);
    node.style.visibility = "hidden";
    layer.append(node);
    return { spec, node, svg: node.firstElementChild as SVGSVGElement, pupils: node.querySelector(".pk-critter__pupils") as SVGGElement };
  });
}
