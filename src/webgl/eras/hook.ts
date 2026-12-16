/**
 * The era stage's test hook, `window.__pkEra`, installed only with `?perf` (as `window.__pkPerf` is): builds, `h`,
 * cubes drawn last frame, frames drawn, the era under the centre, the modules loaded, an era module's own state, and a
 * GPU timer. Its own chunk, so no page without the flag downloads it.
 */
import type { ChapterId } from "@/content/career";
import type { StageFrame } from "../core/stage";
import type { QualityLevel } from "../core/types";
import { matterAt, type Matter } from "./matter";
import type { SlotRect } from "./camera";
import type { Vox } from "./types";

declare global {
  interface Window {
    /** The era stage's test hook, present only with `?perf`. */
    __pkEra?: {
      builds: number[];
      h: number[];
      /** Hand-over cubes drawn in the last frame. */
      cubes: number;
      /** An era's own cubes (the Gamesys win) drawn in the last frame. */
      burst: number;
      /** Undrd's chips drawn in the last frame. */
      chips: number;
      /** The loaded hand-over's matter at its current `h` (matter.ts), with its piece counts; null before one has flown. */
      matter(): (Matter & { h: number; a: number; b: number; cubes: number }) | null;
      frames: number;
      /** The era under the viewport's centre, 1..9, or 0 on the bare floor (and outside Work). */
      era: number;
      quality: QualityLevel;
      /** Era modules linked and drawing. */
      loaded: ChapterId[];
      /** GPU ms per frame by timer query, n frames at the current position (-1 without the extension). */
      gpu(n?: number): Promise<number>;
      /** An era module's own state (its `debug()`), or null before it has loaded. */
      state(id: ChapterId): unknown;
      /** Below 900 px, the slot the last frame drew in (CSS px on screen); null where the stage draws on the whole canvas. */
      anchor: SlotRect | null;
      /** Below 900 px, where a hand-over's cubes stood as they rose from under the screen (CSS px on screen); null otherwise. */
      cloud: SlotRect | null;
      /** The box on screen (CSS px) of the object the last frame stood in its place (its pieces at rest), or null. */
      bounds(): { left: number; top: number; right: number; bottom: number } | null;
    };
  }
}

/** What the director lends the hook: readers of its state, and a way to draw frames on demand while paused. */
export interface HookSource {
  builds(): number[];
  h(): number[];
  cubes(): number;
  burst(): number;
  chips(): number;
  pair(): { a: Vox[]; b: Vox[]; pairs: [number, number][]; h: number } | null;
  frames(): number;
  quality(): QualityLevel;
  work: HTMLElement;
  sections: readonly HTMLElement[];
  loaded(): ChapterId[];
  state(id: ChapterId): unknown;
  anchor(): SlotRect | null;
  cloud(): SlotRect | null;
  bounds(): { left: number; top: number; right: number; bottom: number } | null;
  gl: WebGL2RenderingContext;
  /** A frame at the current position, for drawing on demand. */
  frame(): StageFrame;
  render(f: StageFrame): void;
  pause(on: boolean): void;
}

export function installHook(src: HookSource): void {
  const { gl } = src;
  window.__pkEra = {
    get builds() {
      return src.builds();
    },
    get h() {
      return src.h();
    },
    get cubes() {
      return src.cubes();
    },
    get burst() {
      return src.burst();
    },
    get chips() {
      return src.chips();
    },
    matter() {
      const p = src.pair();
      return p ? { ...matterAt(p.a, p.b, p.pairs, p.h), h: p.h, a: p.a.length, b: p.b.length, cubes: p.pairs.length } : null;
    },
    get frames() {
      return src.frames();
    },
    get era() {
      const centre = window.innerHeight / 2;
      const box = src.work.getBoundingClientRect();
      if (box.top > centre || box.bottom <= centre) return 0;
      let n = 0;
      src.sections.forEach((s, i) => {
        if (s.getBoundingClientRect().top <= centre) n = i + 1;
      });
      return n;
    },
    get quality() {
      return src.quality();
    },
    get loaded() {
      return src.loaded();
    },
    state: (id) => src.state(id),
    get anchor() {
      return src.anchor();
    },
    get cloud() {
      return src.cloud();
    },
    bounds: () => src.bounds(),
    async gpu(n = 30) {
      const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number } | null;
      if (!ext) return -1;
      src.pause(true);
      const queries: WebGLQuery[] = [];
      for (let i = 0; i < n; i++) {
        const q = gl.createQuery()!;
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        src.render(src.frame());
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        queries.push(q);
      }
      let total = 0;
      let got = 0;
      for (let tries = 0; tries < 300 && got < n; tries++) {
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
        got = 0;
        total = 0;
        for (const q of queries) {
          if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
            got++;
            total += Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6;
          }
        }
      }
      for (const q of queries) gl.deleteQuery(q);
      src.pause(false);
      return got ? total / got : -1;
    },
  };
}
