import { describe, expect, it } from "vitest";
import { put } from "./tag";

/** A node whose inline style counts its writes (the vitest environment has no DOM). */
function node() {
  const writes: string[] = [];
  const values: Record<string, string> = {};
  const style = new Proxy(values, {
    set(target, key: string, value: string) {
      writes.push(key);
      target[key] = value;
      return true;
    },
  });
  return { el: { style } as unknown as HTMLElement, writes, values };
}

describe("put", () => {
  it("places, fades and hides a prop", () => {
    const { el, values } = node();
    put(el, 12.34, -5, 0.5);
    expect(values).toEqual({ transform: "translate3d(12.3px,-5.0px,0)", opacity: "0.500", visibility: "visible" });
    put(el, 12.34, -5, 0.001);
    expect(values).toEqual({ transform: "translate3d(12.3px,-5.0px,0)", opacity: "0.001", visibility: "hidden" });
  });

  it("writes only what changed", () => {
    const { el, writes } = node();
    put(el, 1, 2, 1);
    expect(writes).toEqual(["transform", "opacity", "visibility"]);
    writes.length = 0;
    put(el, 1.04, 2, 1);
    expect(writes).toEqual([]);
    put(el, 3, 2, 1);
    expect(writes).toEqual(["transform"]);
    writes.length = 0;
    put(el, 0, 0, 0);
    put(el, 0, 0, 0);
    expect(writes).toEqual(["transform", "opacity", "visibility"]);
  });
});
