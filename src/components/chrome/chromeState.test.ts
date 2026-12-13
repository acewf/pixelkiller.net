import { describe, expect, it } from "vitest";
import { site } from "../../content/site";
import { cellLine, cellNumber, chromeState, cursorLabel, readoutLine } from "./chromeState";

const copy = site.chrome;

describe("readout text", () => {
  it("prints the pointer, the cell count and the kill count", () => {
    const line = readoutLine(copy.readout, { pointer: { x: 412, y: 233 }, killed: new Set([1, 2, 3]), loading: null });
    expect(line).toBe("X 0412 Y 0233 · 27 cells · 03 killed");
  });

  it("counts the fill while the intro loads", () => {
    expect(readoutLine(copy.readout, { pointer: { x: 0, y: 0 }, killed: new Set(), loading: 5 })).toBe("Load 05 / 27");
  });

  it("names a hovered cell by number and project", () => {
    expect(cellLine(copy.readout, { index: 5, title: "Ledger Wallet" })).toBe("Cell 05 Ledger Wallet");
  });
});

describe("cursor label", () => {
  const base = { dragging: false, killed: new Set<number>() };
  it("says KILL over a project cell and DEAD once it is killed", () => {
    expect(cursorLabel(copy.cursor, { ...base, cell: { index: 5, title: "x" } })).toBe("Kill 05");
    expect(cursorLabel(copy.cursor, { ...base, killed: new Set([5]), cell: { index: 5, title: "x" } })).toBe("Dead 05");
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
  it("pads cell numbers", () => {
    expect(cellNumber(7)).toBe("07");
  });
});
