/**
 * GPU time per frame from EXT_disjoint_timer_query_webgl2, where the browser offers it: for the `?perf` sampler and
 * the quality ladder. Its own module, so the era stage's chunk takes the timer without the sampler's readout.
 */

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
