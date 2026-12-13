import { describe, expect, it } from "vitest";
import { parseKilled } from "./killed";

describe("parseKilled", () => {
  it("reads a stored list of cell indices", () => {
    expect(parseKilled("[3,7,26]")).toEqual([3, 7, 26]);
  });
  it("drops duplicates and anything that is not a cell", () => {
    expect(parseKilled('[3,3,-1,27,1.5,"4",null,5]')).toEqual([3, 5]);
  });
  it("survives missing, broken and foreign data", () => {
    expect(parseKilled(null)).toEqual([]);
    expect(parseKilled("")).toEqual([]);
    expect(parseKilled("{nope")).toEqual([]);
    expect(parseKilled('{"a":1}')).toEqual([]);
  });
});
