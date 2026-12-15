import { describe, expect, it } from "vitest";
import { site } from "../../content/site";
import { cellChip, cellLine, cellNumber, chromeState, cursorLabel, readoutLine, readoutParts } from "./chromeState";

const copy = site.chrome;

describe("readout text", () => {
  it("prints the pointer, the cell count and the kill count", () => {
    const line = readoutLine(copy.readout, { pointer: { x: 412, y: 233 }, killed: new Set([1, 2, 3]), loading: null });
    expect(line).toBe("X 0412 Y 0233 · 27 cells · 03 killed");
  });

  it("counts the fill while the intro loads", () => {
    expect(readoutLine(copy.readout, { pointer: { x: 0, y: 0 }, killed: new Set(), loading: 5 })).toBe("Load 05 / 27");
  });

  it("in Work, names the era instead of the cell and kill counts", () => {
    const s = { pointer: { x: 412, y: 233 }, killed: new Set([1]), loading: null, era: { n: 4, name: "Gamesys", build: 1 } };
    expect(readoutLine(copy.readout, s)).toBe("X 0412 Y 0233 · Era 04 / 09 · Gamesys · Build 100");
    const parts = readoutParts(copy.readout, s);
    // The narrow layout keeps only `ERA 04 / 09`.
    expect([parts.era, parts.cells, parts.killed]).toEqual(["Era 04 / 09", "", ""]);
    expect(readoutLine(copy.readout, { ...s, era: { n: 0, name: copy.readout.datum, build: 0 } })).toBe("X 0412 Y 0233 · Datum · Build 000");
  });

  it("reads the era's build from the era stage where it runs", () => {
    const s = { pointer: { x: 0, y: 0 }, killed: new Set<number>(), loading: null, era: { n: 4, name: "Gamesys", build: 1 } };
    const builds = [0, 0, 0.2, 0.72, 0, 0, 0, 0, 0];
    expect(readoutParts(copy.readout, { ...s, builds }).build).toBe("Build 072");
    expect(readoutParts(copy.readout, { ...s, builds: null }).build).toBe("Build 100");
    expect(readoutParts(copy.readout, { ...s, era: null, builds }).build).toBe("");
  });

  it("names the era the stage is building, not the section under the centre, in a hand-over", () => {
    const s = { pointer: { x: 0, y: 0 }, killed: new Set<number>(), loading: null };
    const datum = { n: 0, name: copy.readout.datum, build: 0 };
    // The floor to Undrd: Undrd's section is still below the centre, but its build is under way.
    expect(readoutLine(copy.readout, { ...s, era: datum, builds: [0.4, 0, 0, 0, 0, 0, 0, 0, 0] })).toBe("X 0000 Y 0000 · Era 01 / 09 · Undrd · Build 040");
    // Before any era is on stage, the bare floor.
    expect(readoutParts(copy.readout, { ...s, era: datum, builds: [0, 0, 0, 0, 0, 0, 0, 0, 0] }).eraName).toBe(copy.readout.datum);
    expect(readoutParts(copy.readout, { ...s, era: datum, builds: [0, 0, 0, 0, 0, 0, 0, 0, 0] }).era).toBe("");
    // Undrd to Ledger: the more built of the two, however little either is (a long corridor beside a light era).
    expect(readoutParts(copy.readout, { ...s, era: { n: 1, name: "Undrd", build: 1 }, builds: [0.24, 0.27, 0, 0, 0, 0, 0, 0, 0] }).era).toBe("Era 02 / 09");
    expect(readoutParts(copy.readout, { ...s, era: { n: 5, name: "Nutri-Ventures", build: 1 }, builds: [0, 0, 0, 0, 0.04, 0.08, 0, 0, 0] }).era).toBe("Era 06 / 09");
  });

  it("is unchanged outside Work", () => {
    const s = { pointer: { x: 1, y: 2 }, killed: new Set<number>(), loading: null, era: null };
    expect(readoutLine(copy.readout, s)).toBe("X 0001 Y 0002 · 27 cells · 00 killed");
  });

  it("names a hovered cell by number and project", () => {
    expect(cellLine(copy.readout, { index: 5, title: "Ledger Wallet" })).toBe("Cell 05 Ledger Wallet");
  });
});

describe("cursor label", () => {
  const base = { dragging: false, killed: new Set<number>() };
  it("says KILL over a project cell and OPEN once it is killed", () => {
    expect(cursorLabel(copy.cursor, { ...base, cell: { index: 5, title: "x" } })).toBe("Kill 05");
    expect(cursorLabel(copy.cursor, { ...base, killed: new Set([5]), cell: { index: 5, title: "x" } })).toBe("Open 05");
  });
  it("shows nothing over a hollow cell, and DRAG while orbiting", () => {
    expect(cursorLabel(copy.cursor, { ...base, cell: { index: 4, title: null } })).toBeNull();
    expect(cursorLabel(copy.cursor, { ...base, dragging: true, cell: null })).toBe("Drag");
  });
});

describe("store", () => {
  it("tells subscribers and exposes the kill setter", () => {
    const seen: number[] = [];
    const off = chromeState.subscribe((s) => seen.push(s.killed.size));
    chromeState.setKilled([1, 2]);
    off();
    expect(seen).toEqual([2]);
    expect(chromeState.get().killed.has(2)).toBe(true);
    chromeState.setKilled([]);
  });
  it("tells subscribers when the era or the ground changes, and only then", () => {
    let calls = 0;
    const off = chromeState.subscribe(() => calls++);
    chromeState.setEra({ n: 2, name: "Ledger", build: 1 });
    chromeState.setEra({ n: 2, name: "Ledger", build: 1 });
    chromeState.setGround({ top: "a", mid: "b", bot: "c" });
    chromeState.setGround({ top: "a", mid: "b", bot: "c" });
    off();
    expect(calls).toBe(2);
    expect(chromeState.get().era?.n).toBe(2);
    chromeState.setEra(null);
    chromeState.setGround(null);
  });
  it("pads cell numbers", () => {
    expect(cellNumber(7)).toBe("07");
  });
});

describe("readout notice", () => {
  it("holds a notice until it is cleared, and tells listeners once", () => {
    const seen: (string | null)[] = [];
    const off = chromeState.subscribe((s) => seen.push(s.notice));
    chromeState.setNotice(copy.readout.copied);
    chromeState.setNotice(copy.readout.copied);
    expect(chromeState.get().notice).toBe("Copied");
    chromeState.setNotice(null);
    off();
    expect(seen).toEqual(["Copied", null]);
  });
});

describe("cellChip", () => {
  it("names a project cell's era, its number and its years", () => {
    // Square Enix game sites: cell [2, 2, 2].
    expect(cellChip(26, "Now")).toEqual({ text: "03 · Square Enix · 2018–25", era: "square-enix" });
    // Undrd Control, the open role: cell [0, 2, 2].
    expect(cellChip(24, "Now")?.text).toMatch(/^01 · Undrd · \d{4}–Now$/);
  });
  it("is null over a hollow cell", () => {
    expect(cellChip(13, "Now")).toBeNull();
    expect(cellChip(0, "Now")).toBeNull();
  });
});
