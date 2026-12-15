import { afterEach, describe, expect, it, vi } from "vitest";
import { createTag, put } from "./tag";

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

describe("createTag", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A tag on a stub page: its text is what its markup says, its width 6 px a letter and 17 px of plate; reads counted. */
  function stubbed(fonts = { status: "loaded" }) {
    const page = { reads: 0, text: "" };
    const el = {
      className: "",
      style: { setProperty() {} },
      set innerHTML(html: string) {
        page.text = html.replace(/<[^>]*>/g, "");
      },
      get textContent() {
        return page.text;
      },
      get offsetWidth() {
        page.reads++;
        return page.text.length * 6 + 17;
      },
      remove() {},
    };
    vi.stubGlobal("document", { createElement: () => el, fonts });
    return { page, tag: createTag({ append() {} } as unknown as HTMLElement, "#ff3d8b") };
  }

  it("reads its width from the page only when its count of letters changes", () => {
    const { page, tag } = stubbed();
    expect(tag.width).toBe(0);
    tag.set("Take 01 · <b>Table 000°</b>");
    expect(tag.width).toBe(137);
    // A readout that keeps its length (the angle is padded) is as wide: no read, by a caller or near the edge.
    tag.set("Take 01 · <b>Table 072°</b>");
    expect(tag.width).toBe(137);
    tag.place(1000, 0, 1, 1100, false);
    expect(page.reads).toBe(1);
    tag.set("Take 01 · <b>Table 072°</b> now");
    expect(tag.width).toBe(161);
    expect(page.reads).toBe(2);
  });

  it("reads again a width read while the page's fonts were loading", () => {
    const fonts = { status: "loading" };
    const { page, tag } = stubbed(fonts);
    tag.set("Take 01");
    void tag.width;
    void tag.width;
    expect(page.reads).toBe(2);
    fonts.status = "loaded";
    void tag.width;
    void tag.width;
    expect(page.reads).toBe(3);
  });

  it("takes its look: edge, bright text and plate as custom properties, a solid plate as an attribute", () => {
    const set: Record<string, string> = {};
    const made: { dataset: Record<string, string> }[] = [];
    vi.stubGlobal("document", {
      createElement: () => {
        const el = { className: "", dataset: {} as Record<string, string>, style: { setProperty: (k: string, v: string) => (set[k] = v), transform: "", opacity: "", visibility: "" } };
        made.push(el);
        return el;
      },
    });
    const layer = { append() {} } as unknown as HTMLElement;
    createTag(layer, "#ff3d8b", { bright: "#ffe600", ground: "#0b0b0b", solid: true });
    expect(set).toEqual({ "--tc": "#ff3d8b", "--th": "#ffe600", "--tb": "#0b0b0b" });
    expect(made[0].dataset).toEqual({ solid: "" });
    createTag(layer, "#ff3d8b", { ground: "#ffffff" });
    expect(made[1].dataset).toEqual({});
  });

  it("does not measure a tag that is hidden, or that cannot reach the edge", () => {
    const { page, tag } = stubbed();
    tag.set("Take 01");
    tag.place(1090, 0, 0, 1100, false);
    tag.place(100, 0, 1, 1100, false);
    expect(page.reads).toBe(0);
  });
});
