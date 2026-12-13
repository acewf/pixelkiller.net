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
      const { marks, ...demo } = item.demo;
      const texts = [item.title, item.figure, item.body, ...Object.values(demo), ...Object.values(marks ?? {})];
      for (const text of texts) expect(fillFacts(text)).not.toMatch(/[{}]/);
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
  it("rejects an empty demo string", () => {
    expect(() => assertContent(withItems([a, b, { ...c, demo: { ...c.demo, label: " " } }]))).toThrow(/empty demo string/);
  });
});

describe("assertContent chapter checks", () => {
  type Chapters = typeof site.career.chapters;
  const withChapters = (edit: (chapters: Chapters) => Chapters) => ({
    ...site,
    career: { ...site.career, chapters: edit(site.career.chapters.map((c) => ({ ...c, roles: [...c.roles], also: [...c.also] }))) },
  });
  const at = (chapters: Chapters, id: string) => chapters.find((c) => c.id === id)!;

  it("maps every role to one chapter and every project to its chapter's main role", () => {
    for (const r of site.career.roles) {
      const homes = site.career.chapters.filter((c) => c.roles.includes(r.id) || c.also.includes(r.id));
      expect(homes, r.id).toHaveLength(1);
    }
    for (const p of site.career.projects) {
      expect(site.career.chapters.some((c) => c.roles[0] === p.role), p.slug).toBe(true);
    }
    expect(site.career.chapters.map((c) => c.id)).toEqual([
      "undrd",
      "ledger",
      "square-enix",
      "gamesys",
      "nutri-ventures",
      "mobbit",
      "leo-burnett",
      "pkage",
      "novabase",
    ]);
  });

  it("rejects a role in no chapter", () => {
    expect(() => assertContent(withChapters((cs) => (at(cs, "mobbit").also = [], cs)))).toThrow(/"freelance" is in no chapter/);
  });
  it("rejects a role in two chapters", () => {
    expect(() => assertContent(withChapters((cs) => (at(cs, "pkage").also = ["havas"], cs)))).toThrow(/"havas" is in two chapters/);
  });
  it("rejects a project whose role is not a chapter's main role", () => {
    expect(() =>
      assertContent(
        withChapters((cs) => {
          at(cs, "nutri-ventures").roles = ["euro-m"];
          at(cs, "nutri-ventures").also = ["the-hotel"];
          return cs;
        }),
      ),
    ).toThrow(/no project|which is no chapter's main role/);
  });
  it("rejects chapters out of order", () => {
    expect(() =>
      assertContent(
        withChapters((cs) => {
          [cs[1], cs[2]] = [{ ...cs[2], n: 2 }, { ...cs[1], n: 3 }];
          return cs;
        }),
      ),
    ).toThrow(/newest first/);
  });
  it("rejects a chapter with no project", () => {
    expect(() =>
      assertContent(
        withChapters((cs) => {
          at(cs, "mobbit").roles = ["freelance"];
          at(cs, "mobbit").also = ["mobbit"];
          return cs;
        }),
      ),
    ).toThrow(/no project|main role/);
  });
  it("rejects a chapter numbered out of place", () => {
    expect(() => assertContent(withChapters((cs) => (at(cs, "pkage").n = 3, cs)))).toThrow(/position 8/);
  });
});
