import { describe, expect, it } from "vitest";
import { career } from "../../content/career";
import {
  ALIVE,
  cellDelay,
  cubeTimes,
  DELAY_RANGE,
  hAt,
  hSpan,
  inFlight,
  landAt,
  landRise,
  letGoAt,
  present,
  PRESENCE_GLSL,
  STAGGER,
  wAt,
  type Extent,
} from "./build";

/**
 * Work laid out as shipped: each era at its shortest (its first screen, a screen tall, plus one row), and a corridor
 * after it of 85 svh, or 115 beside a light era (20 and 40 below 720 px). The bends the spec allows for its eras
 * (Gamesys tail 0.8, Nutri-Ventures lead 0.9, and below 900 px Leo Burnett's rise, landing as its slot, 64 svh, is
 * wholly on screen) are included: they are the worst case.
 */
function layout(vh: number, narrow: boolean): Extent[] {
  const { chapters } = career;
  const leo = { rise: landRise({ top: 0, bot: 0 }, Math.min(640, Math.max(300, 0.64 * vh)) - vh / 2, vh) };
  const bends: Record<string, Partial<Extent>> = { gamesys: { tail: 0.8 }, "nutri-ventures": { lead: 0.9 }, ...(narrow ? { "leo-burnett": leo } : {}) };
  let y = 2 * vh;
  return chapters.map((ch, i) => {
    const top = y;
    const bot = top + vh + 180;
    const next = chapters[i + 1];
    const light = ch.light || next?.light;
    y = bot + (light ? (narrow ? 0.4 : 1.15) : narrow ? 0.2 : 0.85) * vh;
    return { top, bot, ...bends[ch.id] };
  });
}

/**
 * `handOver`: the length (in screens) of a hand-over between two dark eras. A phone's corridors are short (20 svh), so
 * its hand-overs run about a quarter of a screen, and the two eras of a hand-over can both pass 0.5 for a moment
 * (`overlap`): never any other pair, and only inside their hand-over.
 */
const SIZES = [
  { name: "1440 x 900", vh: 900, narrow: false, handOver: [0.75, 1.2], overlap: false },
  { name: "390 x 844", vh: 844, narrow: true, handOver: [0.2, 0.35], overlap: true },
];

describe("an era's build", () => {
  const vh = 900;
  const e: Extent = { top: 2000, bot: 4000 };

  it("rises over about a screen, holds through the section, and falls", () => {
    expect(wAt(e, e.top - 0.6 * vh, vh)).toBe(0);
    expect(wAt(e, e.top - 0.05 * vh, vh)).toBeCloseTo(0.5, 5);
    expect(wAt(e, e.top + 0.45 * vh, vh)).toBe(1);
    expect(wAt(e, (e.top + e.bot) / 2, vh)).toBe(1);
    expect(wAt(e, e.bot + 0.28 * vh, vh)).toBeCloseTo(0.5, 5);
    expect(wAt(e, e.bot + 0.7 * vh, vh)).toBe(0);
  });

  it("lands where a section asks (landRise): at ALIVE with the centre that far past its top, only ever sooner", () => {
    for (const [at, lead] of [
      [118, 0.55],
      [50, 0.55],
      [-40, 0.55],
      [20, 0.9],
    ]) {
      const bent: Extent = { ...e, lead, rise: landRise({ ...e, lead }, at, vh) };
      expect(wAt(bent, e.top + at, vh), `${at} px, lead ${lead}`).toBeCloseTo(ALIVE, 9);
      expect(hSpan({ top: 0, bot: 500 }, bent, vh)[1]).toBeCloseTo(e.top + at, 6);
      // The fall is the section's own.
      expect(wAt(bent, e.bot + 0.28 * vh, vh)).toBeCloseTo(0.5, 5);
    }
    // Never later than the shipped rise, never before the top.
    expect(landRise(e, 0.4 * vh, vh)).toBe(0.45);
    expect(landRise(e, -0.6 * vh, vh)).toBe(0);
  });

  it("is a pure function of scroll: the same at the same position, whichever way it was reached", () => {
    const down = Array.from({ length: 400 }, (_, i) => wAt(e, 1000 + i * 10, vh));
    const up = Array.from({ length: 400 }, (_, i) => wAt(e, 1000 + (399 - i) * 10, vh)).reverse();
    expect(up).toEqual(down);
  });

  it("rises monotonically, then falls monotonically", () => {
    const ws = Array.from({ length: 600 }, (_, i) => wAt(e, 1000 + i * 8, vh));
    const peak = ws.indexOf(1);
    for (let i = 1; i <= peak; i++) expect(ws[i]).toBeGreaterThanOrEqual(ws[i - 1]);
    for (let i = ws.lastIndexOf(1) + 1; i < ws.length; i++) expect(ws[i]).toBeLessThanOrEqual(ws[i - 1]);
  });

  for (const size of SIZES) {
    it(`keeps two eras both above 0.5 ${size.overlap ? "to the two of a hand-over, inside it," : "from ever happening"} at ${size.name}, with the shipped corridors`, () => {
      const eras = layout(size.vh, size.narrow);
      const end = eras[eras.length - 1].bot + 2 * size.vh;
      for (let c = 0; c < end; c += 4) {
        const ws = eras.map((e) => wAt(e, c, size.vh));
        const above = ws.flatMap((w, i) => (w > 0.5 ? [i] : []));
        const at = `at ${c}: ${ws.map((w) => w.toFixed(2)).join(" ")}`;
        if (!size.overlap || above.length < 2) {
          expect(above.length, at).toBeLessThanOrEqual(1);
          continue;
        }
        expect(above.length, at).toBe(2);
        expect(above[1] - above[0], `${at}: neighbours`).toBe(1);
        const [a, b] = hSpan(eras[above[0]], eras[above[1]], size.vh);
        expect(c, `${at}: inside their hand-over`).toBeGreaterThanOrEqual(a);
        expect(c, `${at}: inside their hand-over`).toBeLessThanOrEqual(b);
      }
    });

    it(`orders the ten hand-overs at ${size.name}: each starts before it ends, and ends before the next starts`, () => {
      const eras = layout(size.vh, size.narrow);
      const spans = Array.from({ length: eras.length + 1 }, (_, j) => hSpan(eras[j - 1] ?? null, eras[j] ?? null, size.vh));
      expect(spans).toHaveLength(10);
      spans.forEach(([a, b], j) => {
        expect(a, `hand-over ${j}`).toBeLessThan(b);
        if (j > 0) expect(spans[j - 1][1], `hand-over ${j - 1} into ${j}`).toBeLessThanOrEqual(a);
      });
      // Between two eras the hand-over runs from the upper era's 0.72 to the lower one's.
      const [a, b] = spans[2];
      expect(wAt(eras[1], a, size.vh)).toBeCloseTo(ALIVE, 5);
      expect(wAt(eras[2], b, size.vh)).toBeCloseTo(ALIVE, 5);
      // About 0.9 of a screen on a wide one, about a quarter on a phone.
      expect((b - a) / size.vh).toBeGreaterThan(size.handOver[0]);
      expect((b - a) / size.vh).toBeLessThan(size.handOver[1]);
    });

    it(`gives h the same value at the same position in both directions at ${size.name}`, () => {
      const eras = layout(size.vh, size.narrow);
      const span = hSpan(eras[0], eras[1], size.vh);
      const at = Array.from({ length: 200 }, (_, i) => span[0] - 100 + i * 9);
      expect([...at].reverse().map((c) => hAt(span, c)).reverse()).toEqual(at.map((c) => hAt(span, c)));
    });
  }
});

describe("cells", () => {
  it("count from the orange cell, out to the far edge", () => {
    expect(cellDelay(-1, 1)).toBe(0);
    expect(cellDelay(-0.6, 1.4)).toBe(0);
    expect(cellDelay(0, 1)).toBeCloseTo(1 / DELAY_RANGE, 9);
    expect(cellDelay(1, -1)).toBeCloseTo(Math.hypot(2, 2) / DELAY_RANGE, 9);
    expect(cellDelay(4, -4)).toBe(1);
  });

  it("let go across the first 0.28 of a hand-over and land across the last 0.28", () => {
    expect(letGoAt(0)).toBe(0);
    expect(letGoAt(1)).toBe(STAGGER);
    expect(landAt(0)).toBeCloseTo(1 - STAGGER, 9);
    expect(landAt(1)).toBe(1);
  });

  it("draws each cell by exactly one pass: the floor at rest at either end, the cubes in flight", () => {
    const grid: [number, number][] = [];
    for (let x = -3; x <= 3; x += 0.25) for (let z = -3; z <= 3; z += 0.25) grid.push([x, z]);
    let checked = 0;
    for (let i = 0; i < grid.length; i += 3) {
      const a = grid[i];
      const b = grid[(i * 31 + 11) % grid.length];
      const t = cubeTimes(a, b);
      for (let k = 0; k <= 100; k++) {
        const h = k / 100;
        const floorA = present(a[0], a[1], 1, h);
        const floorB = present(b[0], b[1], h, 0);
        const cube = inFlight(h, t) ? 1 : 0;
        expect(floorA + cube + floorB, `cube from ${a} to ${b} at h ${h}`).toBe(1);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10_000);
  });

  it("leaves no cell of either object at rest between 0.28 and 0.72, so the programs can switch at 0.5", () => {
    for (let x = -3; x <= 3; x += 0.5)
      for (let z = -3; z <= 3; z += 0.5)
        for (const h of [0.29, 0.4, 0.5, 0.6, 0.71]) {
          expect(present(x, z, 1, h)).toBe(0);
          expect(present(x, z, h, 0)).toBe(0);
        }
  });

  it("writes the GLSL presence rule from the same constants", () => {
    expect(PRESENCE_GLSL).toContain(`PK_STAGGER = ${STAGGER}`);
    expect(PRESENCE_GLSL).toContain(`/ ${DELAY_RANGE}`);
    expect(PRESENCE_GLSL).toContain("vec2(-1.0, 1.0)");
    expect(PRESENCE_GLSL).toContain("step(1.0 - (1.0 - d) * PK_STAGGER, vin) * step(vout, d * PK_STAGGER)");
  });
});
