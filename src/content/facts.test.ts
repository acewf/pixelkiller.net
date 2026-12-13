import { intro, kill } from "@/motion/tokens";
import { describe, expect, it } from "vitest";
import { CELL_COUNT, career, hollowCells } from "./career";
import { CRAFT_FACTS, fillFacts } from "./facts";
import { site } from "./site";
import { assertContent } from "./validate";

describe("fillFacts", () => {
  it("resolves tokens from career and the motion tokens", () => {
    expect(fillFacts("{projects} / {cells}")).toBe(`${career.projects.length} / ${CELL_COUNT}`);
    expect(fillFacts("{hollow}")).toBe(String(hollowCells(career).length));
    expect(fillFacts("{introMin} – {introCap}")).toBe(`${intro.min / 1000} s – ${intro.cap / 1000} s`);
    expect(fillFacts("{killFirst} / {killLater}")).toBe(`${(kill.first / 1000).toFixed(1)} s / ${(kill.later / 1000).toFixed(1)} s`);
  });

  it("renders the figures the issue promises", () => {
    expect(CRAFT_FACTS).toMatchObject({ cells: "27", introMin: "0.6 s", introCap: "2.5 s", killFirst: "1.5 s", killLater: "1.1 s" });
  });

  it("throws on an unknown token", () => {
    expect(() => fillFacts("a {nope} b")).toThrow(/unknown craft fact/);
  });

  it("leaves no brace in any filled craft string", () => {
    for (const item of site.craft.items) {
      for (const text of [item.title, item.figure, item.body]) expect(fillFacts(text)).not.toMatch(/[{}]/);
    }
  });
});

describe("assertContent craft checks", () => {
  const withItems = (items: typeof site.craft.items) => ({ ...site, craft: { ...site.craft, items } });
  const [a, b, c] = site.craft.items;

  it("accepts the shipped content", () => {
    expect(() => assertContent(site)).not.toThrow();
  });
  it("rejects an unknown token", () => {
    expect(() => assertContent(withItems([a, b, { ...c, body: "{bogus}" }]))).toThrow(/unknown token/);
  });
  it("rejects duplicate ids", () => {
    expect(() => assertContent(withItems([a, b, { ...c, id: a.id }]))).toThrow(/duplicate craft id/);
  });
  it("rejects too few or too many items", () => {
    expect(() => assertContent(withItems([a, b]))).toThrow(/3 to 6/);
    expect(() => assertContent(withItems([...site.craft.items, ...site.craft.items.map((i) => ({ ...i, id: i.id }))]))).toThrow();
  });
  it("rejects an empty try", () => {
    expect(() => assertContent(withItems([a, b, { ...c, try: " " }]))).toThrow(/empty "try"/);
  });
});
