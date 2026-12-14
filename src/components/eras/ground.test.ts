import { describe, expect, it } from "vitest";
import { BASE, contrast, ERAS, hexToRgb } from "@/theme/eras";
import { chromeInks, groundAt, HEADER, MIN_CONTRAST, VEIL, type Band } from "./ground";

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

  it("turns to the era's ink over a light era", () => {
    const c = chromeInks(layout("novabase"), 5000, H, H - 23);
    expect([c.top, c.mid, c.bot, c.header.ink]).toEqual([ERAS.novabase.ink, ERAS.novabase.ink, ERAS.novabase.ink, ERAS.novabase.ink]);
    expect(c.readout?.ink).toBe(ERAS.novabase.ink);
  });
});
