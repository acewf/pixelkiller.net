import { describe, expect, it } from "vitest";
import { MODULES, MODULES_DONE, nextLesson } from "@/components/eras/toys/logic";
import { TILE_ORDER, tilesByModules, tilesByScroll } from "./novabase";

describe("Novabase: the course map", () => {
  it("completes the tiles one by one as the section scrolls: none at the top, all nine as the rows run out", () => {
    expect(tilesByScroll(0)).toBe(0);
    expect(tilesByScroll(1)).toBe(9);
    let last = 0;
    const seen = new Set<number>();
    for (let k = 0; k <= 1000; k++) {
      const n = tilesByScroll(k / 1000);
      expect(n).toBeGreaterThanOrEqual(last);
      seen.add(n);
      last = n;
    }
    expect([...seen]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("follows the module counter: three tiles for four modules, the final assessment only at twelve", () => {
    const counts: number[] = [];
    let m = MODULES_DONE;
    for (let i = 0; i <= MODULES; i++) {
      counts.push(tilesByModules(m));
      m = nextLesson(m);
    }
    expect(tilesByModules(MODULES_DONE)).toBe(2);
    expect(tilesByModules(MODULES - 1)).toBe(8);
    expect(tilesByModules(MODULES)).toBe(9);
    expect(tilesByModules(0)).toBe(0);
    expect(counts.slice(0, 10)).toEqual([...counts.slice(0, 10)].sort((a, b) => a - b));
  });

  it("runs the course from the back right to the orange tile, the final assessment, last", () => {
    expect(new Set(TILE_ORDER).size).toBe(9);
    expect(TILE_ORDER[8]).toBe(6);
    // Each lesson is next to the one before it.
    for (let k = 1; k < 9; k++) {
      const [a, b] = [TILE_ORDER[k - 1], TILE_ORDER[k]];
      expect(Math.abs((a % 3) - (b % 3)) + Math.abs(Math.floor(a / 3) - Math.floor(b / 3))).toBe(1);
    }
  });
});
