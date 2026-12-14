import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { career } from "@/content/career";
import { BASE, contrast, corridorGradient, ERAS, luminance, rampAt, type EraPalette } from "./eras";
import { FIGURE_COLOURS } from "@/components/sections/craft/Figures";
import { PRACTICE_CYCLE } from "@/components/sections/Practices";

const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

/** The custom properties of the `[data-era="<id>"] { … }` token block. */
function block(id: string): Record<string, string> {
  const m = new RegExp(`\\[data-era="${id}"\\]\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) throw new Error(`no [data-era="${id}"] block in globals.css`);
  return Object.fromEntries([...m[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim().toLowerCase()]));
}

const entries = Object.entries(ERAS) as [keyof typeof ERAS, EraPalette][];

/** The custom properties of the one CSS rule whose selector is exactly `selector`. */
function rule(selector: string): Record<string, string> {
  const at = css.split(`\n${selector} {`);
  if (at.length !== 2) throw new Error(`expected one \`${selector}\` rule in globals.css, found ${at.length - 1}`);
  const body = at[1].slice(0, at[1].indexOf("}"));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim().toLowerCase()]));
}

describe("colours set in CSS, never inline, agree with TypeScript", () => {
  it.each(entries)("swatch %s: --dot and --tint", (id, e) => {
    expect(rule(`[data-swatch="${id}"]`)).toEqual({ "--dot": e.dot.toLowerCase(), "--tint": e.tint.toLowerCase() });
  });

  const ramps = entries.flatMap(([id, e]) => (e.ramps ? (["dawn", "dusk"] as const).map((dir) => [id, dir, e.ramps![dir]] as const) : []));
  it.each(ramps)("ramp %s %s: --pk-ramp is corridorGradient", (id, dir, stops) => {
    expect(rule(`[data-ramp-era="${id}"][data-ramp="${dir}"]`)).toEqual({ "--pk-ramp": corridorGradient(stops, dir).toLowerCase() });
  });

  it.each(Object.entries(FIGURE_COLOURS))("craft figure %s: --fa and --fb", (id, [fa, fb]) => {
    expect(rule(`#craft-fig-${id}`)).toEqual({ "--fa": fa.toLowerCase(), "--fb": fb.toLowerCase() });
  });

  it("gives the Practices cards only markers that read at 5.5:1 on the Signal ground", () => {
    for (const id of PRACTICE_CYCLE) expect(contrast(ERAS[id].dot, BASE.ground), id).toBeGreaterThanOrEqual(5.5);
  });
});

describe("CSS and TypeScript era tokens agree", () => {
  it("has a palette for every chapter, and no other", () => {
    expect(Object.keys(ERAS).sort()).toEqual(career.chapters.map((c) => c.id).sort());
  });

  it.each(entries)("%s", (id, e) => {
    const b = block(id);
    const want: Record<string, string> = { "--acc": e.acc, "--acc2": e.acc2, "--pk-muted": e.muted };
    if (e.light) {
      Object.assign(want, {
        "--pk-ground": e.tint,
        "--pk-ink": e.ink,
        "--pk-ink-soft": e.light.inkSoft,
        "--pk-ink-quiet": e.light.inkQuiet,
        "--pk-faint": e.light.faint,
        "--pk-line": e.light.line,
        "--pk-accent": e.textAccent,
        "--pk-on-accent": e.light.onAccent,
      });
    } else {
      // A dark era stays on the Signal ground, ink and accent.
      expect(b["--pk-ground"]).toBeUndefined();
      expect(b["--pk-ink"]).toBeUndefined();
      expect(b["--pk-accent"]).toBeUndefined();
      expect(e.ink).toBe(BASE.ink);
      expect(e.textAccent).toBe(BASE.accent);
    }
    expect(b).toEqual(Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v.toLowerCase()])));
  });

  it("light chapters are exactly the eras with a light palette", () => {
    for (const ch of career.chapters) expect(Boolean(ERAS[ch.id].light), ch.id).toBe(ch.light);
  });
});

describe("contrast (WCAG 2.x)", () => {
  it.each(entries)("%s: text at least 4.5:1, the title accent at least 3:1", (id, e) => {
    // Dark eras are read against their full tint and against the bare Signal ground; light eras against their ground.
    const grounds = e.light ? [e.tint] : [e.tint, BASE.ground];
    const text = [e.ink, e.muted, e.textAccent, ...(e.light ? [e.light.inkSoft, e.light.inkQuiet, e.light.faint] : [BASE.inkSoft])];
    for (const g of grounds) {
      for (const t of text) expect(contrast(t, g), `${id}: ${t} on ${g}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(e.acc, g), `${id}: accent ${e.acc} on ${g}`).toBeGreaterThanOrEqual(3);
    }
    if (e.light) expect(contrast(e.light.onAccent, e.textAccent), `${id}: on-accent`).toBeGreaterThanOrEqual(4.5);
  });

  it("matches the spec's table to one decimal", () => {
    // Spec #28, section 4.1: ink and muted against the full tint.
    const table: Record<string, [number, number]> = {
      undrd: [16.2, 8.6],
      ledger: [16.6, 8.1],
      "square-enix": [16.7, 8.4],
      gamesys: [16.6, 9.1],
      "nutri-ventures": [14.6, 7.2],
      mobbit: [16.1, 9.3],
      "leo-burnett": [15.5, 9.6],
      pkage: [15.9, 8.9],
      novabase: [14.0, 6.1],
    };
    for (const [id, [ink, muted]] of Object.entries(table)) {
      const e = ERAS[id as keyof typeof ERAS];
      expect(contrast(e.ink, e.tint)).toBeCloseTo(ink, 0);
      expect(contrast(e.muted, e.tint)).toBeCloseTo(muted, 0);
    }
  });
});

describe("ramps", () => {
  const ramps = entries.flatMap(([id, e]) => (e.ramps ? (["dawn", "dusk"] as const).map((dir) => [`${id} ${dir}`, e, e.ramps![dir]] as const) : []));

  it("exist for the light eras only", () => {
    expect(ramps.map(([name]) => name)).toEqual(["nutri-ventures dawn", "nutri-ventures dusk", "leo-burnett dawn", "leo-burnett dusk", "novabase dawn", "novabase dusk"]);
  });

  it.each(ramps)("%s rises monotonically in luminance from the Signal ground to the era's ground", (_, e, stops) => {
    expect(stops[0]).toEqual([0, BASE.ground]);
    expect(stops.at(-1)).toEqual([1, e.tint]);
    let last = -1;
    for (let i = 0; i <= 400; i++) {
      const l = luminance(rampAt(stops, i / 400));
      expect(l).toBeGreaterThanOrEqual(last);
      last = l;
    }
    for (let i = 1; i < stops.length; i++) expect(stops[i][0]).toBeGreaterThan(stops[i - 1][0]);
  });

  it("puts a corridor's stops between 10% and 90%, dawns downwards and dusks upwards", () => {
    const stops = ERAS["nutri-ventures"].ramps!.dawn;
    expect(corridorGradient(stops, "dawn")).toBe(
      "linear-gradient(to bottom, #07080a 10%, #2c0a0b 34%, #9a221d 50%, #f0643f 64.4%, #ffc98b 77.2%, #fff3d6 90%)",
    );
    expect(corridorGradient(stops, "dusk").startsWith("linear-gradient(to top, #07080a 10%")).toBe(true);
  });
});
