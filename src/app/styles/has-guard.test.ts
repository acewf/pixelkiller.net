import { readStyles } from "@/test/styles";
import { describe, expect, it } from "vitest";

/**
 * :has() rules the page can afford. Chrome re-checks a :has() whenever an element changes in a way its argument tests,
 * and then restyles everything the rule's subject could match under the anchor. Two shapes made that every frame, for
 * every <span> on the page (round 2 of the performance work):
 * - an argument that tests `[style…]`: then every inline style write (a prop's transform, an era's `--w`) is such a change;
 * - an html, :root, body or main anchor whose subject is a bare type or `*`: then the restyle reaches every element of that type.
 */

/** Splits at commas outside parentheses, brackets and strings. */
function splitTop(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      out.push(list.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(list.slice(start).trim());
  return out.filter(Boolean);
}

/** The argument of each `:name(` in a selector, parentheses balanced. */
function pseudoArgs(selector: string, name: string): string[] {
  const out: string[] = [];
  const open = `:${name}(`;
  for (let at = selector.indexOf(open); at !== -1; at = selector.indexOf(open, at + 1)) {
    let depth = 1;
    let i = at + open.length;
    for (; i < selector.length && depth > 0; i++) {
      if (selector[i] === "(") depth++;
      else if (selector[i] === ")") depth--;
    }
    out.push(selector.slice(at + open.length, i - 1));
  }
  return out;
}

/** A complex selector's compounds, split at combinators outside parentheses and brackets. */
function compounds(selector: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const c of selector.trim()) {
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    if (depth === 0 && (c === " " || c === ">" || c === "+" || c === "~")) {
      if (current) out.push(current);
      current = "";
    } else current += c;
  }
  if (current) out.push(current);
  return out;
}

/** Whether a compound could match any element of a type (or any element at all): no class, id or attribute narrows it. */
function bare(compound: string): boolean {
  // What is left once every pseudo-class and pseudo-element (with its argument) is taken out.
  let rest = "";
  let depth = 0;
  for (let i = 0; i < compound.length; i++) {
    const c = compound[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (depth === 0 && c === ":") {
      while (i + 1 < compound.length && /[:\w-]/.test(compound[i + 1])) i++;
      continue;
    }
    if (depth === 0 && c !== ")") rest += c;
  }
  if (/[.#[]/.test(rest)) return false;
  // `:is(a, b)` and `:where(a, b)` are as bare as their barest subject.
  const inner = [...pseudoArgs(compound, "is"), ...pseudoArgs(compound, "where")];
  if (inner.length > 0) return inner.some((list) => splitTop(list).some((s) => bare(compounds(s).at(-1) ?? "")));
  return true;
}

/** The selectors of every style rule in a stylesheet (at-rule preludes left out). */
function selectors(css: string): string[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...text.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((p) => p && !p.startsWith("@")).flatMap(splitTop);
}

/** What is wrong with each :has() rule in `css`, as `selector: reason`. */
function hasProblems(css: string): string[] {
  const problems: string[] = [];
  for (const selector of selectors(css)) {
    if (!selector.includes(":has(")) continue;
    if (pseudoArgs(selector, "has").some((arg) => arg.includes("[style"))) problems.push(`${selector}: tests [style] inside :has()`);
    const parts = compounds(selector);
    const anchoredOnRoot = /^(html|:root|body|main)\b/.test(parts[0]) && parts[0].includes(":has(");
    if (anchoredOnRoot && parts.length > 1 && bare(parts.at(-1)!)) problems.push(`${selector}: root-level :has() over a bare type`);
  }
  return problems;
}

describe(":has() rules", () => {
  it("none tests inline style, none anchored on html restyles a whole element type", () => {
    expect(hasProblems(readStyles())).toEqual([]);
  });

  it("catches the shapes that restyled every span on each frame", () => {
    const old = `
      .pk-dock__scene:has(> .pk-era-stage[data-stage="on"][style*="visible"]) > .pk-dock__plate { visibility: hidden; }
      @media (prefers-reduced-motion: no-preference) {
        html[data-enhancer="hic"][data-transition]:has(canvas.pk-curtain:is([data-state="running"], [data-state="closed"])) :is(.line-mask > span, .fade-in),
        .pk-snap-in :is(.line-mask > span, .fade-in) { animation-play-state: paused; }
      }
      :root:has(.open) * { color: red; }
      html:has(.open) p::after { color: red; }
      body:has(.open) span { color: red; }
      main:has(.open) * { color: red; }`;
    expect(hasProblems(old)).toHaveLength(6);
  });

  it("lets narrowed subjects and non-root anchors through", () => {
    const fine = `
      html:has([data-not-found]) .pk-hud { display: none; }
      html:has(.pk-header details[open]) .pk-hud::before { opacity: 0; }
      html:not([data-tier="css"]) :is(#top, section:has(> .css-hero)) { background: none; }
      html[data-x]:has(canvas.pk-curtain) :is(.pk-hero-line, .fade-in) { animation-play-state: paused; }
      .a:has(> .b[data-shown]) > span { color: red; }`;
    expect(hasProblems(fine)).toEqual([]);
  });
});
