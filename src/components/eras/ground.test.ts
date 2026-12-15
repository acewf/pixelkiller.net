import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BASE, contrast, ERAS, hexToRgb } from "@/theme/eras";
import { chromeInks, chromeVars, groundAt, HEADER, hudEnd, hudFull, MIN_CONTRAST, VEIL, watchGround, type Band } from "./ground";

/** A page like the home page at 1440×900: dark eras, a dawn, a light era, a dusk, more dark eras. */
const H = 900;
const corridor = 0.16 * H;
function layout(id: "nutri-ventures" | "novabase"): Band[] {
  const e = ERAS[id];
  const top = 4000;
  const section = 2400;
  return [
    { top, bottom: top + corridor, kind: "ramp", dir: "dawn", stops: e.ramps!.dawn, ink: e.ink },
    { top: top + corridor, bottom: top + corridor + section, kind: "solid", color: e.tint, ink: e.ink },
    { top: top + corridor + section, bottom: top + 2 * corridor + section, kind: "ramp", dir: "dusk", stops: e.ramps!.dusk, ink: e.ink },
  ];
}

const mix = (a: readonly number[], b: readonly number[], k: number) => [0, 1, 2].map((i) => a[i] * k + b[i] * (1 - k)) as [number, number, number];

describe("the ground under a point", () => {
  const bands = layout("nutri-ventures");
  it("is the Signal ground outside the bands, the era's ground inside, and runs the ramps between", () => {
    expect(groundAt(bands, 100).base).toBe(true);
    expect(groundAt(bands, 5000).color).toEqual(hexToRgb("#fff3d6"));
    // The ramp's ends are flat for the first and last 10% of the corridor.
    expect(groundAt(bands, 4000 + corridor * 0.05).color).toEqual(hexToRgb(BASE.ground));
    expect(groundAt(bands, 4000 + corridor * 0.95).color).toEqual(hexToRgb("#fff3d6"));
    // The dusk reads backwards: light at its top, dark at its bottom.
    const dusk = bands[2];
    expect(groundAt(bands, dusk.top + 1).color).toEqual(hexToRgb("#fff3d6"));
    expect(groundAt(bands, dusk.bottom - 1).color).toEqual(hexToRgb(BASE.ground));
  });
});

describe("the chrome's ink over the light eras and their corridors", () => {
  for (const id of ["nutri-ventures", "novabase"] as const) {
    for (const narrow of [false, true]) {
      it(`${id} at ${narrow ? 390 : 1440}: the header and the readout reach 4.5:1 at every scroll position`, () => {
        const bands = layout(id);
        const h = narrow ? 844 : H;
        const readoutY = narrow ? 13 : h - 23;
        let checked = 0;
        for (let y = 3000; y < 7000; y += 2) {
          const c = chromeInks(bands, y, h, readoutY);
          // The veil is 84% opaque: what shows is the veil over the real ground, at the top, middle and bottom of the header.
          for (const vy of [0, HEADER / 2, HEADER]) {
            const under = groundAt(bands, y + vy).color;
            expect(contrast(mix(c.header.color, under, VEIL), c.header.ink), `header at ${y}+${vy}`).toBeGreaterThanOrEqual(MIN_CONTRAST);
          }
          if (c.readout) expect(contrast(c.readout.color, c.readout.ink), `readout at ${y}`).toBeGreaterThanOrEqual(MIN_CONTRAST);
          checked++;
        }
        expect(checked).toBe(2000);
      });
    }
  }

  it("is the Signal ink on the Signal ground, with no readout plate", () => {
    const c = chromeInks(layout("novabase"), 0, H, H - 23);
    expect([c.top, c.mid, c.bot, c.header.ink]).toEqual([BASE.ink, BASE.ink, BASE.ink, BASE.ink]);
    expect(c.readout).toBeNull();
  });

  it("says when the header's veil is over a band, from any of its samples (below 900px the chip sits on that veil)", () => {
    const bands = layout("novabase");
    expect(chromeInks(bands, 0, H, H - 23).headerOnBand).toBe(false);
    expect(chromeInks(bands, 5000, H, H - 23).headerOnBand).toBe(true);
    // The dawn starts at 4000: only the header's bottom sample (80px) is on it, while the chip's centre (71px) is not.
    const edge = chromeInks(bands, 4000 - HEADER, 844, 71);
    expect(edge.headerOnBand).toBe(true);
    expect(edge.readout).toBeNull();
  });

  it("samples the header's real height (88px below 900px), not a fixed 80", () => {
    const bands = layout("novabase");
    // The dawn starts at 4000: 84px of header reach it, so only an 88px header samples it.
    expect(chromeInks(bands, 4000 - 84, 844, 75, 88).headerOnBand).toBe(true);
    expect(chromeInks(bands, 4000 - 84, 844, 75).headerOnBand).toBe(false);
  });

  it("turns to the era's ink over a light era", () => {
    const c = chromeInks(layout("novabase"), 5000, H, H - 23);
    expect([c.top, c.mid, c.bot, c.header.ink]).toEqual([ERAS.novabase.ink, ERAS.novabase.ink, ERAS.novabase.ink, ERAS.novabase.ink]);
    expect(c.readout?.ink).toBe(ERAS.novabase.ink);
  });
});

describe("what the watch writes", () => {
  it("writes the Signal values on the plain ground and removes the readout's plate", () => {
    const v = chromeVars(chromeInks(layout("novabase"), 0, H, H - 23));
    expect(v["--chrome-top"]).toBe(BASE.ink);
    expect(v["--hdr-ink"]).toBe(BASE.ink);
    expect(v["--hdr-ground"]).toBe("rgb(7 8 10)");
    expect([v["--ro-ground"], v["--ro-ink"]]).toEqual([null, null]);
  });

  it("writes the readout's plate and ink over a light era", () => {
    const v = chromeVars(chromeInks(layout("novabase"), 5000, H, H - 23));
    expect(v["--ro-ground"]).toBe("rgb(238 242 247)");
    expect(v["--ro-ink"]).toBe(ERAS.novabase.ink);
  });
});

describe("the readout's full line", () => {
  const spans = [
    { id: "top", top: 0, bottom: 900 },
    { id: "work", top: 3000, bottom: 9000 },
  ] as const;

  it("is full over the hero at any width, compact between", () => {
    expect(hudFull(spans, 877, 390)).toBe(true);
    expect(hudFull(spans, 900, 1440)).toBe(false);
    expect(hudFull(spans, 2000, 1440)).toBe(false);
  });

  it("is full over Work only from 1280px wide", () => {
    expect(hudFull(spans, 3000, 1280)).toBe(true);
    expect(hudFull(spans, 3000, 1279)).toBe(false);
    expect(hudFull(spans, 9000, 1440)).toBe(false);
  });
});

describe("the chip at the end of the page", () => {
  it("steps aside from just above Contact, and only on a page that has one", () => {
    expect(hudEnd(10000, 9000)).toBe(false);
    expect(hudEnd(10000, 9904)).toBe(true);
    expect(hudEnd(10000, 11000)).toBe(true);
    expect(hudEnd(null, 11000)).toBe(false);
  });
});

/** A page reduced to what `watchGround` reads: a light era under the whole viewport, the chip, its readout, one target. */
function fakePage() {
  const frames: FrameRequestCallback[] = [];
  const observers: { cb: () => void; on: Set<unknown> }[] = [];
  const el = (rect = { top: 0, height: 0 }) => {
    const attrs = new Set<string>();
    const props = new Map<string, string>();
    return {
      rect,
      attrs,
      props,
      dataset: {} as Record<string, string>,
      closest: () => null,
      getBoundingClientRect: () => ({ top: rect.top, bottom: rect.top + rect.height, height: rect.height }),
      toggleAttribute: (name: string, force: boolean) => (force ? attrs.add(name) : attrs.delete(name), force),
      removeAttribute: (name: string) => attrs.delete(name),
      style: {
        getPropertyValue: (name: string) => props.get(name) ?? "",
        setProperty: (name: string, value: string) => props.set(name, value),
        removeProperty: (name: string) => props.delete(name),
      },
    };
  };
  const era = el({ top: -1000, height: 6000 });
  era.dataset.era = "novabase";
  const hud = el();
  const readout = el({ top: 877, height: 11 });
  const target = el();
  const root = el();
  vi.stubGlobal("window", { scrollY: 1000, innerWidth: 1440, innerHeight: H, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("document", {
    body: el(),
    getElementById: () => null,
    querySelector: (s: string) => (s === ".pk-hud" ? hud : s === ".pk-readout" ? readout : null),
    querySelectorAll: (s: string) => (s === "[data-chrome-ink]" ? [target] : s.startsWith("section") ? [era] : []),
  });
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      on = new Set<unknown>();
      constructor(cb: () => void) {
        observers.push({ cb, on: this.on });
      }
      observe(t: unknown) {
        this.on.add(t);
      }
      unobserve(t: unknown) {
        this.on.delete(t);
      }
      disconnect() {
        this.on.clear();
      }
    },
  );
  /** Runs the frames asked for so far. */
  const tick = () => frames.splice(0).forEach((cb) => cb(0));
  const resize = (t: unknown) => observers.filter((o) => o.on.has(t)).forEach((o) => o.cb());
  return { frames, tick, resize, hud, readout, target, root: root as unknown as HTMLElement };
}

describe("the watch", () => {
  let page: ReturnType<typeof fakePage>;
  beforeEach(() => {
    page = fakePage();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("draws again on the next frame after the chip changes size with `data-hud`, from its new centre", () => {
    const read = vi.spyOn(page.readout, "getBoundingClientRect");
    const stop = watchGround(page.root);
    expect(page.root.dataset.hud).toBe("compact");
    expect(read).toHaveBeenCalledTimes(1);
    // The flip asked for a frame: nothing else (no scroll, no resize) may be needed for the chip to be put right.
    expect(page.frames).toHaveLength(1);
    page.tick();
    expect(read).toHaveBeenCalledTimes(2);
    stop();
  });

  it("reads the readout's centre again when the readout changes size (a mode, the loading count)", () => {
    const stop = watchGround(page.root);
    page.tick();
    const read = vi.spyOn(page.readout, "getBoundingClientRect");
    page.resize(page.readout);
    expect(page.frames).toHaveLength(1);
    page.tick();
    expect(read).toHaveBeenCalledTimes(1);
    stop();
  });

  it("puts the chrome back for the watch that is left when another stops (two overlap on a route change)", () => {
    const leaving = watchGround(page.root);
    const staying = watchGround(page.root);
    page.tick();
    expect(page.target.props.get("--ro-ink")).toBe(ERAS.novabase.ink);
    expect(page.hud.attrs.has("data-plate")).toBe(true);
    leaving();
    // The watch that left cleared what both wrote; the one that stays draws it again on the next frame.
    expect(page.target.props.has("--ro-ink")).toBe(false);
    page.tick();
    expect(page.target.props.get("--ro-ink")).toBe(ERAS.novabase.ink);
    expect(page.hud.attrs.has("data-plate")).toBe(true);
    expect(page.root.dataset.hud).toBe("compact");
    staying();
  });
});
