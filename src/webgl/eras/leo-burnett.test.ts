import { afterEach, describe, expect, it, vi } from "vitest";
import { career } from "../../content/career";
import { ALIVE, clamp01, cubeTimes, hAt, hSpan, stages, wAt, type Extent } from "./build";
import { makeCamera, project, viewFor } from "./camera";
import { createEra, leoBurnettVoxels, MORPH_FREE, MORPH_SECONDS, NARROW_RISE, stepMorph, stickerShow, tableAngle, toScreen } from "./leo-burnett";
import type { EraFrame, EraPiece, Vox } from "./types";
import { STRIDE } from "./voxels";

/** Work laid out as shipped (as build.test.ts lays it out): each era a screen tall plus a row, then its corridor. */
function layout(vh: number, narrow: boolean): Extent[] {
  let y = 2 * vh;
  return career.chapters.map((ch, i) => {
    const top = y;
    const bot = top + vh + 180;
    const light = ch.light || career.chapters[i + 1]?.light;
    y = bot + (light ? (narrow ? 0.4 : 1.15) : narrow ? 0.2 : 0.85) * vh;
    const bend = ch.id === "gamesys" ? { tail: 0.8 } : ch.id === "nutri-ventures" ? { lead: 0.9 } : ch.id === "leo-burnett" && narrow ? { rise: NARROW_RISE } : {};
    return { top, bot, ...bend };
  });
}

describe("Leo Burnett: the turntable", () => {
  for (const [vh, narrow] of [
    [900, false],
    [844, true],
  ] as const) {
    it(`is at angle 0 whenever a hand-over touching the era is in flight (${vh} px tall)`, () => {
      const eras = layout(vh, narrow);
      const i = career.chapters.findIndex((c) => c.id === "leo-burnett");
      const e = eras[i];
      const spans = [hSpan(eras[i - 1], e, vh), hSpan(e, eras[i + 1], vh)];
      let flying = 0;
      let turned = 0;
      for (let c = e.top - 2 * vh; c < e.bot + 2 * vh; c += 2) {
        const angle = tableAngle(wAt(e, c, vh), clamp01((c - e.top) / (e.bot - e.top)));
        if (spans.some((s) => hAt(s, c) > 0 && hAt(s, c) < 1)) {
          flying++;
          expect(angle, `at ${c}`).toBe(0);
        }
        if (angle > 0.1) turned++;
      }
      expect(flying).toBeGreaterThan(100);
      expect(turned).toBeGreaterThan(100);
    });
  }

  it("makes one turn over the section, from 0 back to 0", () => {
    expect(tableAngle(1, 0)).toBe(0);
    expect(tableAngle(1, 0.5)).toBeCloseTo(Math.PI, 6);
    expect(tableAngle(1, 1)).toBe(0);
    for (let k = 0; k <= 100; k++) {
      const a = tableAngle(1, k / 100);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(2 * Math.PI);
    }
  });
});

describe("Leo Burnett: the morph", () => {
  it("runs on the wall clock: the car in 1.2 s, however the frames fall", () => {
    let x = 0;
    let t = 0;
    while (x < 1 - 1e-9) {
      x = stepMorph(x, 1, 0.05, 1);
      t += 0.05;
    }
    expect(t).toBeCloseTo(MORPH_SECONDS, 5);
    expect(stepMorph(x, 1, 0.05, 1)).toBe(1);
    expect(stepMorph(0, 1, 0.6, 1)).toBeCloseTo(0.5, 6);
    expect(stepMorph(0, 1, 5, 1)).toBe(1);
  });

  it("runs back when pressed again mid-way", () => {
    let x = stepMorph(0, 1, 0.48, 1);
    expect(x).toBeCloseTo(0.4, 6);
    x = stepMorph(x, 0, 0.24, 1);
    expect(x).toBeCloseTo(0.2, 6);
  });

  it("never starts near a hand-over: at rest it waits until the era is built", () => {
    expect(stepMorph(0, 1, 0.016, 0.8)).toBe(0);
    expect(stepMorph(1, 0, 0.016, 0.8)).toBe(1);
    expect(stepMorph(0, 1, 0.016, 0.5)).toBe(0);
  });

  it("under way as the build falls, eases to its end before a hand-over can start, never snapping", () => {
    // The visitor scrolls away mid-morph: the build falls from 1 to the hand-over's start, a little each frame.
    let x = 0.3;
    let w = 1;
    let worst = 0;
    while (w > ALIVE) {
      w = Math.max(ALIVE, w - 0.004);
      const next = stepMorph(x, 1, 1 / 60, w);
      expect(next).toBeGreaterThanOrEqual(x);
      worst = Math.max(worst, next - x);
      x = next;
      if (w <= 0.74) expect(x, `at build ${w}`).toBe(1);
    }
    // No frame takes more than a few percent of the morph.
    expect(worst).toBeLessThan(0.1);
    // Still, it hurries: what is left goes in a third of a second.
    let y = 0.5;
    let t = 0;
    while (y < 1 && t < 2) {
      y = stepMorph(y, 1, 1 / 60, 0.85);
      t += 1 / 60;
    }
    expect(t).toBeLessThan(0.35);
  });

  it("finishes at once only when a jump lands mid-hand-over", () => {
    expect(stepMorph(0.4, 1, 0.016, ALIVE)).toBe(1);
    expect(stepMorph(0.4, 0, 0.016, 0.2)).toBe(0);
  });

  // Below 900 px the toy sits right under the slot (scene.css: `clamp(300px, 64svh, 640px)` tall; the button's row 20 px
  // below it, 48 px tall), so it is on screen as soon as the slot is. Laid out as shipped, from the section's top.
  for (const [width, vh] of [
    [390, 844],
    [360, 640],
    [820, 1180],
    [834, 1194],
  ] as const) {
    it(`below 900 px, is free by the time the slot is wholly on screen, its hand-over landed (${width} x ${vh})`, () => {
      const top = 10_000;
      const e: Extent = { top, bot: top + 3 * vh, rise: NARROW_RISE };
      const slot = Math.min(640, Math.max(300, 0.64 * vh));
      const toyBottom = top + slot + 20 + 48;
      // The centre when the slot's bottom, then the toy's less 16 px, reach the bottom of the screen.
      for (const c of [top + slot - vh / 2, toyBottom - 16 - vh / 2]) {
        const w = wAt(e, c, vh);
        expect(w, `at ${c - top} px past the top`).toBeGreaterThanOrEqual(MORPH_FREE);
        expect(stepMorph(0, 1, 0.1, w)).toBeGreaterThan(0);
      }
      // The hand-over into the era has landed before then: it ends where the build reaches ALIVE.
      expect(hSpan({ top: top - 1000, bot: top - 0.4 * vh }, e, vh)[1]).toBeLessThan(top + slot - vh / 2);
    });
  }

  it("bends only the rise below 900 px: the hand-over in still ends at ALIVE, the fall is the shipped one", () => {
    const vh = 844;
    const e: Extent = { top: 10_000, bot: 13_000 };
    const bent: Extent = { ...e, rise: NARROW_RISE };
    const [, end] = hSpan({ top: 8000, bot: 9600 }, bent, vh);
    expect(wAt(bent, end, vh)).toBeCloseTo(ALIVE, 6);
    for (let c = e.top; c < e.bot + vh; c += 7) if (c > e.top + 0.45 * vh) expect(wAt(bent, c, vh)).toBe(wAt(e, c, vh));
  });
});

describe("Leo Burnett: the stickers", () => {
  it("are whole at rest and gone while the morph's cubes are in the air", () => {
    expect(stickerShow(0)).toBe(1);
    expect(stickerShow(1)).toBe(1);
    for (let k = 8; k <= 92; k++) expect(stickerShow(k / 100), `at ${k}%`).toBe(0);
    // They pop off as the first cubes let go and back on as the last land, never jumping.
    for (let k = 0; k < 100; k++) expect(Math.abs(stickerShow((k + 1) / 100) - stickerShow(k / 100))).toBeLessThan(0.3);
  });

  it("pop on only from the build at which a press shows its result at once", () => {
    vi.stubGlobal("document", { getElementById: () => null });
    const era = createEra();
    const at = (w: number, real = 0.1) =>
      era.update({ w, stages: stages(w), progress: 0.3, time: 0, dt: real, real, still: false, quality: 2, pointer: [0, 0, 0], cursor: [-1, 0], narrow: true });
    const state = () => era.debug!() as { morph: number; stickers: number };
    // The director bends its build by this below 900 px.
    expect(era.narrowRise).toBe(NARROW_RISE);
    era.toy!("car");
    at(MORPH_FREE - 0.005);
    expect(state()).toMatchObject({ morph: 0, stickers: 0 });
    at(MORPH_FREE);
    expect(state().morph).toBeGreaterThan(0);
    at(1, MORPH_SECONDS);
    expect(state()).toMatchObject({ morph: 1, stickers: 1 });
    vi.unstubAllGlobals();
  });

  it("are placed with the camera's own projection, without allocating", () => {
    for (const [w, h, yaw, pitch] of [
      [1440, 900, -30, 22],
      [390, 844, -30, 28],
      [820, 1180, -12, 30],
    ]) {
      const view = viewFor(w, h);
      const cam = makeCamera({ yaw, pitch, zoom: 0.97, tz: 0, tx: 0.73, ty: -0.1 }, view);
      for (const [x, y, z] of [
        [2.4, 1.6, -2.2],
        [-2.9, 0.9, 1.2],
        [2.3, 0.06, 0],
        [-1.4, 1.05, 0.5],
      ]) {
        const want = project(cam, view, x, y, z);
        const got = toScreen(cam, view, x, y, z);
        expect(got.x).toBeCloseTo(want.x, 6);
        expect(got.y).toBeCloseTo(want.y, 6);
        expect(got.s).toBeCloseTo(want.s, 6);
      }
    }
    const view = viewFor(1440, 900);
    const cam = makeCamera({ yaw: -30, pitch: 22, zoom: 1, tz: 0 }, view);
    expect(toScreen(cam, view, 0, 0, 0)).toBe(toScreen(cam, view, 1, 1, 1));
  });
});

describe("Leo Burnett: the morph's cubes", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A product cut as the model's would be: n pieces round the table, each in one floor cell. */
  const pieces = (n: number, part: string, colour: [number, number, number], r0: number): EraPiece[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const r = r0 * (0.3 + 0.7 * ((i * 7) % 11) / 10);
      return { pos: [r * Math.cos(a), 0.3, r * 0.4 * Math.sin(a)], size: [0.1, 0.1, 0.1], color: colour, part, shape: "box" };
    });
  const cut = [pieces(72, "turntable", [0.05, 0.05, 0.05], 2.1), pieces(144, "trainer", [0.9, 0.9, 0.9], 1.2), pieces(144, "car", [1, 0.24, 0.55], 1.4)];
  const frame = (progress: number, real: number): EraFrame => ({
    w: 1,
    stages: stages(1),
    progress,
    time: 0,
    dt: real,
    real,
    still: false,
    quality: 2,
    pointer: [0, 0, 0],
    cursor: [-1, 0],
    narrow: false,
  });
  const mid = (progress: number) => {
    vi.stubGlobal("document", { getElementById: () => null });
    const era = createEra();
    era.toy!("car");
    era.update(frame(progress, MORPH_SECONDS * 0.5));
    return era;
  };

  it("fly every product piece of the trainer into one of the car, turned with the table, each in one colour", () => {
    const era = mid(0.3);
    const { angle } = era.debug!() as { angle: number };
    expect(angle).toBeGreaterThan(0.1);
    const thrown = era.burst!(cut);
    expect(thrown.count).toBe(144);
    expect(thrown.h).toBeCloseTo(0.5, 6);
    // The pieces as they were flown before the cache: the products of leoBurnettVoxels, turned by the table's angle.
    const [a, b] = leoBurnettVoxels(false, cut);
    const from = a.findIndex((v) => v.part === "trainer");
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const turn = (v: Vox): [number, number, number] => [c * v.p[0] - s * v.p[2], v.p[1], s * v.p[0] + c * v.p[2]];
    for (let k = 0; k < thrown.count; k++) {
      const o = k * STRIDE;
      const pa = turn(a[from + k]);
      const pb = turn(b[from + k]);
      expect([...thrown.data.subarray(o, o + 3)].map((n) => +n.toFixed(4))).toEqual(pa.map((n) => +n.toFixed(4)));
      expect([...thrown.data.subarray(o + 6, o + 9)].map((n) => +n.toFixed(4))).toEqual(pb.map((n) => +n.toFixed(4)));
      // One flight colour from let-go to landing: the colour of the trainer piece it leaves (not the flight palette).
      expect([...thrown.data.subarray(o + 18, o + 21)]).toEqual([...thrown.data.subarray(o + 15, o + 18)]);
      expect([...thrown.data.subarray(o + 15, o + 18)].map((n) => +n.toFixed(5))).toEqual(a[from + k].c.map((n) => +n.toFixed(5)));
      const [t0, t1] = cubeTimes([pa[0], pa[2]], [pb[0], pb[2]]);
      expect(thrown.data[o + 28]).toBeCloseTo(t0, 5);
      expect(thrown.data[o + 29]).toBeCloseTo(t1, 5);
    }
  });

  it("fly in the car's colours when the morph runs from the car, and keep their colour when pressed again mid-way", () => {
    const era = mid(0.3);
    era.update(frame(0.3, MORPH_SECONDS));
    expect((era.debug!() as { morph: number }).morph).toBe(1);
    era.toy!("trainer");
    era.update(frame(0.3, MORPH_SECONDS * 0.25));
    const [, b] = leoBurnettVoxels(false, cut);
    const from = b.findIndex((v) => v.part === "car");
    const thrown = era.burst!(cut);
    expect(thrown.count).toBe(144);
    const flight = (k: number) => [...thrown.data.subarray(k * STRIDE + 15, k * STRIDE + 21)].map((n) => +n.toFixed(5));
    for (let k = 0; k < thrown.count; k++) expect(flight(k)).toEqual([...b[from + k].c, ...b[from + k].c].map((n) => +n.toFixed(5)));
    // Pressed again mid-way it runs back: the cubes in the air keep the colour they left in.
    const before = Array.from({ length: thrown.count }, (_, k) => flight(k));
    era.toy!("car");
    era.update(frame(0.3, 0.05));
    const again = era.burst!(cut);
    expect(Array.from({ length: again.count }, (_, k) => flight(k))).toEqual(before);
  });

  it("are made once per cut, and only turned again when the table turns", () => {
    const era = mid(0.3);
    const first = era.burst!(cut);
    const data = first.data;
    const snapshot = Float32Array.from(data);
    expect(era.burst!(cut).data).toBe(data);
    expect(Float32Array.from(data)).toEqual(snapshot);
    era.update(frame(0.32, 0.01));
    const turned = era.burst!(cut);
    expect(turned.data).toBe(data);
    expect(turned.data[0]).not.toBeCloseTo(snapshot[0], 4);
    // Back where it was: the same cubes as before, turned from the same pieces.
    era.update(frame(0.3, 0.01));
    const back = era.burst!(cut);
    for (let k = 0; k < back.count * STRIDE; k++) if (k % STRIDE !== 28 && k % STRIDE !== 29) expect(back.data[k]).toBeCloseTo(snapshot[k], 4);
  });
});
