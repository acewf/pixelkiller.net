/**
 * Frame sampler behind `?perf`. Records the interval between frames, the time
 * the draw callback takes on the main thread and, where the browser offers
 * EXT_disjoint_timer_query_webgl2, the GPU time, for a fixed number of frames.
 * Then it reports p50, p95, the worst frame and how many missed 25 ms (a
 * dropped 60 Hz frame), writes the report to `window.__pkPerf`, logs it, and
 * shows it in a small readout.
 *
 * Headless Chrome gives timings that move a lot from run to run: measure in a
 * headed browser with vsync on, and on the device for mobile.
 */

export interface PerfSeries {
  p50: number;
  p95: number;
  max: number;
}

export interface PerfReport {
  frames: number;
  /** Interval between frames, ms. */
  interval: PerfSeries;
  /** Time spent in the draw callback, ms. */
  cpu: PerfSeries;
  /** GPU time per frame, ms, or null where the timer query is unavailable. */
  gpu: PerfSeries | null;
  /** Intervals longer than 25 ms. */
  dropped: number;
  quality: number;
}

/** GPU time per frame from EXT_disjoint_timer_query_webgl2, where the browser offers it. */
export interface GpuTimer {
  begin(): void;
  end(): void;
  /** The most recent finished measurement in ms (null until one arrives), plus every one since the last call. */
  drain(): { latest: number | null; all: number[] };
  dispose(): void;
}

export function createGpuTimer(gl: WebGL2RenderingContext): GpuTimer | null {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null;
  if (!ext) return null;
  const pending: WebGLQuery[] = [];
  let open: WebGLQuery | null = null;
  let latest: number | null = null;
  return {
    begin() {
      if (open || pending.length > 8) return;
      open = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, open);
    },
    end() {
      if (!open) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(open);
      open = null;
    },
    drain() {
      const finished: number[] = [];
      while (pending.length) {
        const query = pending[0];
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
        pending.shift();
        finished.push(Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6);
        gl.deleteQuery(query);
      }
      // The disjoint flag covers everything since it was last read, and reading clears it:
      // read it once per drain and drop the whole batch if the GPU's clock was disturbed.
      const all = finished.length && !gl.getParameter(ext.GPU_DISJOINT_EXT) ? finished : [];
      if (all.length) latest = all[all.length - 1];
      return { latest, all };
    },
    dispose() {
      if (gl.isContextLost()) return;
      if (open) gl.endQuery(ext.TIME_ELAPSED_EXT);
      for (const q of pending) gl.deleteQuery(q);
      if (open) gl.deleteQuery(open);
      pending.length = 0;
      open = null;
    },
  };
}

export interface FrameSampler {
  /** Call at the start of the draw, with the quality level in force. */
  begin(quality: number): void;
  /** Call after the last GL call of the draw, with any GPU timings that finished since the last frame (ms). */
  end(gpuResults?: number[]): void;
  /** Forget the previous frame's time (after the loop was parked), so the gap is not counted. */
  rest(): void;
  /** Removes the readout. */
  dispose(): void;
}

declare global {
  interface Window {
    __pkPerf?: PerfReport & { done: boolean };
  }
}

const DROPPED_MS = 25;
/** A gap this long means the loop was parked or the tab hidden; it is not a frame. */
const GAP_MS = 250;

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;

function series(values: number[]): PerfSeries {
  const sorted = [...values].sort((a, b) => a - b);
  return { p50: percentile(sorted, 0.5), p95: percentile(sorted, 0.95), max: sorted[sorted.length - 1] ?? 0 };
}

export function createFrameSampler(samples = 600): FrameSampler {
  const intervals: number[] = [];
  const cpu: number[] = [];
  const gpu: number[] = [];
  let previous = 0;
  let started = 0;
  let quality = 2;
  let finished = false;
  const readout = document.createElement("pre");
  readout.setAttribute("aria-hidden", "true");
  readout.dataset.pkPerf = "";
  readout.style.cssText =
    "position:fixed;left:12px;bottom:44px;z-index:200;margin:0;padding:6px 8px;pointer-events:none;font:11px/1.4 ui-monospace,monospace;color:#ecedee;background:rgb(0 0 0 / .72);";
  document.body.append(readout);

  const report = (): PerfReport => ({
    frames: intervals.length,
    interval: series(intervals),
    cpu: series(cpu),
    gpu: gpu.length ? series(gpu) : null,
    dropped: intervals.filter((ms) => ms > DROPPED_MS).length,
    quality,
  });

  const show = (done: boolean) => {
    const r = report();
    window.__pkPerf = { ...r, done };
    const f = (v: number) => v.toFixed(1);
    readout.textContent =
      `${done ? "perf done" : "perf"} ${r.frames}/${samples} Q${r.quality}\n` +
      `frame p50 ${f(r.interval.p50)} p95 ${f(r.interval.p95)} max ${f(r.interval.max)} ms · dropped ${r.dropped}\n` +
      `cpu   p50 ${f(r.cpu.p50)} p95 ${f(r.cpu.p95)} ms` +
      (r.gpu ? `\ngpu   p50 ${f(r.gpu.p50)} p95 ${f(r.gpu.p95)} ms` : "\ngpu   n/a");
    if (done) console.info("[perf]", JSON.stringify(window.__pkPerf));
  };

  return {
    begin(q) {
      quality = q;
      const now = performance.now();
      if (previous && now - previous < GAP_MS && !finished) intervals.push(now - previous);
      previous = now;
      started = now;
    },
    end(gpuResults = []) {
      if (finished) return;
      gpu.push(...gpuResults);
      cpu.push(performance.now() - started);
      if (intervals.length % 30 === 0) show(false);
      if (intervals.length >= samples) {
        finished = true;
        show(true);
      }
    },
    rest() {
      previous = 0;
    },
    dispose() {
      readout.remove();
    },
  };
}
