import { readStyles } from "@/test/styles";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { beat, bezier, dur, ease, grainCycle, kill, scrambleAt, stagger, staggerLine } from "./tokens";

const css = readStyles();
const token = (name: string) => new RegExp(`--pk-${name}:\\s*([^;]+);`).exec(css)?.[1].trim();

describe("CSS and TypeScript tokens agree", () => {
  it.each(Object.entries(ease))("ease %s", (name, curve) => {
    expect(token(`ease-${name}`)).toBe(`cubic-bezier(${curve.join(", ")})`);
  });
  it.each(Object.entries(dur))("dur %s", (n, ms) => {
    expect(token(`dur-${n}`)).toBe(`${ms}ms`);
  });
  it("stagger", () => {
    expect(token("stagger")).toBe(`${stagger}ms`);
    expect(token("stagger-line")).toBe(`${staggerLine}ms`);
  });
  it("grain cycle", () => {
    expect(token("grain-cycle")).toBe(`${grainCycle}ms`);
  });
  it("beat", () => {
    expect(token("beat")).toBe(`${beat}ms`);
    expect(Math.round(60_000 / 124)).toBe(beat);
  });
});

describe("kill timings", () => {
  it("the first kill is 1,500 ms and later ones 1,100 ms", () => {
    expect(kill.first).toBe(1500);
    expect(kill.later).toBe(1100);
  });
  it("splits into a closing and an opening half, and never blocks past the kill", () => {
    expect(kill.coverShare).toBeGreaterThan(0);
    expect(kill.coverShare).toBeLessThan(1);
    expect(kill.openFloor).toBeLessThan(kill.later * (1 - kill.coverShare));
    expect(kill.dither).toBeLessThan(kill.later);
  });
});

describe("bezier", () => {
  it("pins the ends and rises monotonically for ease-out", () => {
    expect(bezier(ease.out, 0)).toBe(0);
    expect(bezier(ease.out, 1)).toBe(1);
    expect(bezier(ease.out, 0.1)).toBeGreaterThan(0.1);
  });
  it("snap overshoots", () => {
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => bezier(ease.snap, i / 50)));
    expect(peak).toBeGreaterThan(1);
  });
});

describe("scrambleAt", () => {
  const fixed = () => 0;
  it("keeps length, spaces and punctuation, settles left to right", () => {
    const text = "CELL 05 · LEDGER";
    expect(scrambleAt(text, 0, fixed)).toHaveLength(text.length);
    expect(scrambleAt(text, 0, fixed)[4]).toBe(" ");
    expect(scrambleAt(text, 0.5, fixed).slice(0, 8)).toBe(text.slice(0, 8));
    expect(scrambleAt(text, 1, fixed)).toBe(text);
  });
});

describe("no literal durations or easings outside the token block", () => {
  /** A cubic-bezier, a Tailwind duration or delay, or a number of seconds or milliseconds. */
  const LITERAL = /cubic-bezier\(|\bduration-\d|\bdelay-\d|\b(?!0s\b)\d*\.?\d+m?s\b/;
  /** A keyword easing (`ease`, `ease-in-out`), which hides a curve nobody chose. `linear` is allowed (scroll-driven timelines), and so is `steps()`: the grain steps through its frames. */
  const KEYWORD_EASING_CSS = /(?<![\w-])ease(?:-in-out|-in|-out)?(?![\w-])/;
  /** The same in TypeScript, where a bare `ease` is the token object (`ease.out`): only the keyword forms, quoted or after a duration. */
  const KEYWORD_EASING = /(?<![\w-])ease-(?:in-out|in|out)(?![\w-])|["'`]ease["'`]|\d(?:ms|s)\s+ease(?![\w.-])/;
  /**
   * Tailwind's `transition-colors`, `animate-spin` and `ease-out` utilities (with any variant prefix, `hover:` or
   * `sm:group-hover:`): they bring their own default duration and easing. A bare `transition` counts only as a class
   * (right after a quote or a variant colon), so prose that says "transition" is left alone.
   */
  const BARE_UTILITY = /(?<![\w.-])(?:transition-[a-z]+(?:-[a-z]+)*|animate-[a-z][a-z-]*|ease-(?:in|out|in-out|linear))(?![\w-])/;
  /**
   * A bare number as a duration in JavaScript: a `duration:` or `delay:` option, a numeric `.animate(frames, 300)`,
   * or a timer's delay argument, in function or arrow form (`setTimeout(() => go(), 250)`).
   */
  const JS_DURATION = new RegExp(
    [
      String.raw`\b(?:duration|delay|durationMs|delayMs)\s*[:=]\s*[\d_.]+`,
      String.raw`\b(?:setTimeout|setInterval)\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*?,\s*[\d_.]+\s*\)`,
      String.raw`\.animate\s*\((?:[^()]|\([^()]*\))*?,\s*[\d_.]+\s*\)`,
    ].join("|"),
  );

  const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
    );
  const isSource = (file: string) => !file.endsWith(".test.ts") && !file.endsWith(".test.tsx");

  /**
   * A bare `transition` token in a class list: a quoted string of class-like tokens that is only `transition`, or
   * has another utility (a hyphen, a variant colon or a bracket) beside it. Prose ("the kill transition runs once")
   * has no such neighbour.
   */
  const bareTransitions = (code: string): string[] =>
    [...code.matchAll(/(["'`])([^"'`\n]*)\1/g)].flatMap(([, , text]) => {
      const tokens = text.trim().split(/\s+/);
      if (!tokens.includes("transition")) return [];
      const classLike = tokens.every((t) => /^[!\w:\[\]()./%#-]+$/.test(t));
      const hasUtility = tokens.length === 1 || tokens.some((t) => t !== "transition" && /[:\-[]/.test(t));
      return classLike && hasUtility ? ["transition"] : [];
    });
  /** The sanctioned form: a transition utility whose duration and easing are both tokens, in the same class list. */
  const SANCTIONED = /(?<![\w-])transition(?:-[a-z]+)*(?=(?=[^"'`\n]*duration-\(--pk-dur-\d\))[^"'`\n]*ease-\(--pk-ease-[a-z]+\))/g;

  const scan = (text: string, rules: RegExp[]): string[] => {
    const code = stripComments(text).replace(SANCTIONED, "");
    const found = rules.flatMap((rule) => code.match(new RegExp(rule, "g")) ?? []);
    return rules.includes(BARE_UTILITY) ? [...found, ...bareTransitions(code)] : found;
  };
  const hitsIn = (dirs: string[], rules: RegExp[], skip: (file: string) => boolean = () => false) =>
    dirs
      .flatMap((dir) => files(join(__dirname, dir)))
      .filter((file) => isSource(file) && !skip(file))
      .flatMap((file) => scan(readFileSync(file, "utf8"), rules).map((m) => `${file}: ${m}`));

  it("the stylesheet (globals.css and src/app/styles)", () => {
    const start = css.indexOf("--pk-ease-out:");
    const end = css.indexOf("}", start);
    const outside = css.slice(0, start) + css.slice(end);
    expect(scan(outside, [LITERAL, KEYWORD_EASING_CSS])).toEqual([]);
  });

  it("src/webgl", () => {
    // The GLSL easing constants are generated from the tokens (chunks.ts), so no literal curve appears there either.
    expect(hitsIn(["../webgl"], [LITERAL, KEYWORD_EASING, JS_DURATION])).toEqual([]);
  });

  it("src/components", () => {
    expect(hitsIn(["../components"], [LITERAL, KEYWORD_EASING, BARE_UTILITY, JS_DURATION])).toEqual([]);
  });

  it("src/app", () => {
    expect(hitsIn(["../app"], [LITERAL, KEYWORD_EASING, BARE_UTILITY, JS_DURATION])).toEqual([]);
  });

  it("src/motion (apart from the tokens themselves)", () => {
    expect(hitsIn(["."], [LITERAL, KEYWORD_EASING, BARE_UTILITY, JS_DURATION], (file) => file.endsWith("/tokens.ts"))).toEqual([]);
  });

  it("the scan itself catches what it should", () => {
    expect(scan("transition: color 0.3s ease;", [LITERAL, KEYWORD_EASING_CSS]).length).toBe(2);
    expect(scan('el.style.transition = "opacity 300ms ease";', [LITERAL, KEYWORD_EASING]).length).toBeGreaterThan(0);
    expect(scan("const e = ease.out; import { ease } from 'x'; bezier(ease.inout, t);", [KEYWORD_EASING])).toEqual([]);
    expect(scan("transition: color var(--pk-dur-3) var(--pk-ease-out);", [LITERAL, KEYWORD_EASING_CSS])).toEqual([]);
    expect(scan('<a className="transition-colors hover:text-ink animate-spin">', [BARE_UTILITY]).length).toBe(2);
    expect(scan("el.animate(frames, { duration: 300 }); setTimeout(fn, 250);", [JS_DURATION]).length).toBe(2);
    expect(scan("setTimeout(() => go(), 250);", [JS_DURATION]).length).toBe(1);
    expect(scan("window.setInterval(() => { tick(a(b)); }, 1_000);", [JS_DURATION]).length).toBe(1);
    expect(scan("el.animate(frames, 300);", [JS_DURATION]).length).toBe(1);
    expect(scan("setTimeout(() => go(), dur[3]); el.animate(frames, dur[4]);", [JS_DURATION])).toEqual([]);
    expect(scan('className="sm:hover:transition-colors md:animate-spin hover:ease-out"', [BARE_UTILITY]).length).toBe(3);
    expect(scan('className="transition hover:text-ink"', [BARE_UTILITY]).length).toBe(1);
    expect(scan('className="flex gap-2 transition hover:text-ink"', [BARE_UTILITY]).length).toBe(1);
    expect(scan('className="transition"', [BARE_UTILITY]).length).toBe(1);
    expect(scan('className="motion-safe:transition-transform motion-safe:duration-(--pk-dur-2)"', [BARE_UTILITY]).length).toBe(1);
    expect(scan('className="flex transition-colors duration-(--pk-dur-3) ease-(--pk-ease-out)"', [BARE_UTILITY])).toEqual([]);

    expect(scan('const note = "The kill transition runs once"; // a page transition', [BARE_UTILITY])).toEqual([]);
    expect(scan("setTimeout(fn, dur[3]); animate(frames, { duration: dur[3] });", [JS_DURATION])).toEqual([]);
    expect(scan("animation: pk-ruler-travel linear both; background: linear-gradient(red, blue);", [KEYWORD_EASING_CSS, LITERAL])).toEqual([]);
  });
});
