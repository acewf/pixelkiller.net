/**
 * The nine eras' colours: the single source. The CSS twin is the `[data-era="<id>"]` blocks in
 * src/app/globals.css (eras.test.ts fails if they drift); the corridors' gradients and the chrome's
 * ink are computed from the ramps here, and the era stage will generate its GLSL from the same stops.
 *
 * Dark eras keep the Signal ground and ink and re-scope only `--acc`, `--acc2` and `--pk-muted`; their
 * colour arrives as light on the floor, up to `tint` at full build. Light eras re-scope the full set,
 * as a theme does. Ratios are WCAG 2.x (spec #28, section 4.1).
 */
import type { ChapterId } from "@/content/career";

export type Hex = `#${string}`;
export type Rgb = readonly [number, number, number];
/** A ramp stop: position 0..1 and a colour. Luminance rises along every ramp. */
export type Stop = readonly [number, Hex];

/** The Signal theme's ground and ink, the base under every dark era. */
export const BASE = { ground: "#07080a", ink: "#ecedee", inkSoft: "#d4d7da", accent: "#ff5b37" } as const satisfies Record<string, Hex>;

export interface EraPalette {
  /** The ground at full build: a dark era's tint of light on the floor, or a light era's ground. */
  tint: Hex;
  ink: Hex;
  muted: Hex;
  /** The title accent (large text only, 3:1). */
  acc: Hex;
  acc2: Hex;
  /** The accent used for small text: `--pk-accent`. */
  textAccent: Hex;
  /** The marker in the era list and the rail. */
  dot: Hex;
  /** The light its cubes throw on the floor (era stage). */
  glow: Rgb;
  /** The colours its cubes take in the air (era stage). */
  flight: readonly Hex[];
  /** Light eras only: the rest of the token set. */
  light?: { inkSoft: Hex; inkQuiet: Hex; faint: Hex; line: Hex; onAccent: Hex };
  /** Light eras only: the ground ramps in (dawn) and out (dusk). Each runs from the base ground at 0 to `tint` at 1. */
  ramps?: { dawn: readonly Stop[]; dusk: readonly Stop[] };
}

export const ERAS: Record<ChapterId, EraPalette> = {
  undrd: {
    tint: "#0b1114",
    ink: "#ecedee",
    muted: "#9fb1b7",
    acc: "#39d0c0",
    acc2: "#ff5b37",
    textAccent: "#ff5b37",
    dot: "#39d0c0",
    glow: [0.224, 0.816, 0.753],
    flight: ["#9ea1a3", "#61696e", "#33b7ab"],
  },
  ledger: {
    tint: "#0e0b1a",
    ink: "#ecedee",
    muted: "#aba3c9",
    acc: "#b79cff",
    acc2: "#5cf2b8",
    textAccent: "#ff5b37",
    dot: "#b79cff",
    glow: [0.718, 0.612, 1],
    flight: ["#b79cff", "#66549e", "#38305c", "#8570cc", "#4d4280", "#5cf2b8"],
  },
  // The logo's own tones: its red (#ed1c24), its black and the white it stands on.
  "square-enix": {
    tint: "#0c0c0d",
    ink: "#ecedee",
    muted: "#a9a9ae",
    acc: "#ed1c24",
    acc2: "#f4f4f4",
    textAccent: "#ff5b37",
    dot: "#ed1c24",
    glow: [0.929, 0.11, 0.141],
    flight: ["#ed1c24", "#a3141a", "#2a2a2d", "#d9d9dc"],
  },
  gamesys: {
    tint: "#1c0607",
    ink: "#ecedee",
    muted: "#d4a7a2",
    acc: "#e43229",
    acc2: "#f6ece4",
    textAccent: "#ff5b37",
    dot: "#e43229",
    glow: [0.894, 0.196, 0.161],
    flight: ["#e43229", "#9c1c18", "#cfd4da", "#f6ece4"],
  },
  "nutri-ventures": {
    tint: "#fff3d6",
    ink: "#1b1f3b",
    muted: "#4a4f73",
    acc: "#17703a",
    acc2: "#a82c0b",
    textAccent: "#a82c0b",
    dot: "#ff8a5c",
    glow: [1, 0.76, 0.24],
    flight: ["#f0669c", "#4fb36b", "#ffc23d", "#2eb8c4"],
    light: { inkSoft: "#2e3357", inkQuiet: "#2e3357", faint: "#4a4f73", line: "#1b1f3b", onAccent: "#fff3d6" },
    ramps: {
      dawn: [[0, "#07080a"], [0.3, "#2c0a0b"], [0.5, "#9a221d"], [0.68, "#f0643f"], [0.84, "#ffc98b"], [1, "#fff3d6"]],
      dusk: [[0, "#07080a"], [0.3, "#161433"], [0.52, "#4b3a7a"], [0.7, "#c77f9b"], [0.86, "#ffd2a6"], [1, "#fff3d6"]],
    },
  },
  mobbit: {
    tint: "#14110a",
    ink: "#ecedee",
    muted: "#c9b48a",
    acc: "#ffb000",
    acc2: "#ff8a7a",
    textAccent: "#ff5b37",
    dot: "#ffb000",
    glow: [1, 0.69, 0],
    flight: ["#ffb000", "#ff8a7a", "#4a4030", "#ffd36b"],
  },
  "leo-burnett": {
    // A deep gold, not the old lemon #ffe600 (2026-12-15: the owner found the lemon too bright over a whole section);
    // its small-text accent darkened with it, to keep the margin it had over the floor's grid lines (5.6:1 flat).
    tint: "#d9a400",
    ink: "#0b0b0b",
    muted: "#3b3700",
    acc: "#0b0b0b",
    acc2: "#ff3d8b",
    textAccent: "#6b002e",
    dot: "#ff3d8b",
    glow: [1, 0.239, 0.545],
    flight: ["#ff3d8b", "#0b0b0b", "#f4f4f4", "#2a2a2a"],
    light: { inkSoft: "#262300", inkQuiet: "#262300", faint: "#3b3700", line: "#0b0b0b", onAccent: "#d9a400" },
    ramps: {
      dawn: [[0, "#07080a"], [0.3, "#241700"], [0.5, "#5e4300"], [0.68, "#9a7200"], [0.84, "#c89400"], [1, "#d9a400"]],
      dusk: [[0, "#07080a"], [0.3, "#2a0026"], [0.52, "#8f1a5a"], [0.7, "#e0407a"], [0.86, "#e8804a"], [1, "#d9a400"]],
    },
  },
  pkage: {
    tint: "#2a0026",
    ink: "#ecedee",
    muted: "#d9a3c8",
    acc: "#ff2ea6",
    acc2: "#c6ff00",
    textAccent: "#ff5b37",
    dot: "#ff2ea6",
    glow: [1, 0.18, 0.651],
    flight: ["#ff2ea6", "#c6ff00", "#ff7cc6", "#ffffff"],
  },
  novabase: {
    // A soft grey-blue paper, not the old #eef2f7 (2026-12-15: the owner found the near-white hard on the eyes); its
    // small-text accent darkened with it, to keep the margin it had over the floor's grid lines (5.6:1 flat).
    tint: "#dde3eb",
    ink: "#10233f",
    muted: "#4a5b78",
    acc: "#0b4fb8",
    acc2: "#8a4600",
    textAccent: "#9e320f",
    dot: "#5b7fb8",
    glow: [0.043, 0.31, 0.722],
    flight: ["#0b4fb8", "#c99a2e", "#8a9bb5", "#ffffff"],
    light: { inkSoft: "#23385a", inkQuiet: "#23385a", faint: "#4a5b78", line: "#10233f", onAccent: "#dde3eb" },
    ramps: {
      dawn: [[0, "#07080a"], [0.3, "#0d1a33"], [0.5, "#1f3d6e"], [0.68, "#5b7fb8"], [0.84, "#a9c0e0"], [1, "#dde3eb"]],
      dusk: [[0, "#07080a"], [0.3, "#11152a"], [0.52, "#2a3558"], [0.7, "#6a7fa6"], [0.86, "#b8c6dc"], [1, "#dde3eb"]],
    },
  },
};

/** The bare floor before the first era and after the last: no body, three greys. */
export const DATUM = { glow: [0.8, 0.5, 0.42] as Rgb, flight: ["#9ea1a3", "#68696f", "#ccced4"] as readonly Hex[] };

/* ------------------------------------------------------------------ colour maths */

export const hexToRgb = (hex: string): Rgb => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as unknown as Rgb;
};

export const rgbToCss = (c: Rgb): string => `rgb(${c.map((v) => Math.round(v * 255)).join(" ")})`;

/** WCAG 2.x relative luminance. */
export function luminance(c: Rgb | string): number {
  const rgb = typeof c === "string" ? hexToRgb(c) : c;
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}

/** WCAG 2.x contrast ratio, 1..21. */
export function contrast(a: Rgb | string, b: Rgb | string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The colour of a ramp at `t` (0..1): linear in sRGB between stops, as a CSS gradient draws it. */
export function rampAt(stops: readonly Stop[], t: number): Rgb {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < stops.length; i++) {
    const [p0, c0] = stops[i - 1];
    const [p1, c1] = stops[i];
    if (x <= p1 || i === stops.length - 1) {
      const k = p1 === p0 ? 1 : Math.min(1, Math.max(0, (x - p0) / (p1 - p0)));
      const a = hexToRgb(c0);
      const b = hexToRgb(c1);
      return [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * k) as unknown as Rgb;
    }
  }
  return hexToRgb(stops[stops.length - 1][1]);
}

/**
 * Where a ramp sits in its corridor: it starts 10% in and ends 10% before the end, so the corridor's
 * ends are flat. The CSS gradient (`corridorGradient`) and the chrome (`ground.ts`) both use this.
 */
export const RAMP_INSET = 0.1;

/**
 * A corridor's CSS background. A dawn runs dark to light downwards; a dusk light to dark, so its
 * stops are read backwards.
 */
export function corridorGradient(stops: readonly Stop[], dir: "dawn" | "dusk"): string {
  const at = (p: number) => `${+((RAMP_INSET + (1 - 2 * RAMP_INSET) * p) * 100).toFixed(2)}%`;
  return `linear-gradient(${dir === "dawn" ? "to bottom" : "to top"}, ${stops.map(([p, c]) => `${c} ${at(p)}`).join(", ")})`;
}
