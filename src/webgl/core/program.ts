/**
 * Compiles and links a program without blocking: with KHR_parallel_shader_compile
 * the driver works off-thread, completion is polled once per frame from the next,
 * and the result is read once a fence says the GPU has caught up; without it the
 * result is checked straight away. Resolves null (after logging the
 * driver's message) on failure, or on abort / context loss. Abort with the
 * reason "context-lost" when the objects belong to a context that was lost.
 */
export function linkProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
  label: string,
  signal?: AbortSignal,
): Promise<WebGLProgram | null> {
  const vertex = gl.createShader(gl.VERTEX_SHADER);
  const fragment = gl.createShader(gl.FRAGMENT_SHADER);
  const program = gl.createProgram();
  const release = () => {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
  };
  if (!vertex || !fragment || !program) {
    release();
    if (program) gl.deleteProgram(program);
    return Promise.resolve(null);
  }

  gl.shaderSource(vertex, vertexSource);
  gl.compileShader(vertex);
  gl.shaderSource(fragment, fragmentSource);
  gl.compileShader(fragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);

  const finish = (): WebGLProgram | null => {
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
      release();
      return program;
    }
    // A context lost meanwhile (a stage disposed mid-compile) reports every status as null: not a shader error to log.
    if (gl.isContextLost()) return null;
    for (const [shader, stage] of [[vertex, "vertex"], [fragment, "fragment"]] as const) {
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error(`[webgl] ${label} ${stage} shader: ${gl.getShaderInfoLog(shader)}`);
      }
    }
    console.error(`[webgl] ${label} link: ${gl.getProgramInfoLog(program)}`);
    release();
    gl.deleteProgram(program);
    return null;
  };

  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  if (!parallel) return Promise.resolve(finish());

  return new Promise((resolve) => {
    /**
     * Set once the driver reports the link done. What `finish` reads next (LINK_STATUS, then the caller's uniform
     * locations) is a synchronous round trip to the GPU process, which waits behind every command sent before it: in the
     * load window that was up to ~57 ms. Read once the GPU has passed this fence, the queue it waits behind is short.
     */
    let fence: WebGLSync | null = null;
    const poll = () => {
      if (signal?.aborted || gl.isContextLost()) {
        // A hidden tab stalls this poll; if the context was lost (and maybe restored)
        // meanwhile, these objects died with it and must not be deleted on the new one.
        if (!gl.isContextLost() && signal?.reason !== "context-lost") {
          if (fence) gl.deleteSync(fence);
          release();
          gl.deleteProgram(program);
        }
        resolve(null);
      } else if (fence) {
        if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return void requestAnimationFrame(poll);
        gl.deleteSync(fence);
        resolve(finish());
      } else if (gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        // Sent now: WebKit keeps a fence in the context's queue, never signalled, until something flushes it (a context
        // that draws nothing else, the curtain's under reduced motion, never would).
        gl.flush();
        if (fence) requestAnimationFrame(poll);
        else resolve(finish());
      } else {
        requestAnimationFrame(poll);
      }
    };
    // Not in this task: the link was only just sent, and the status is not in before the next frame anyway.
    requestAnimationFrame(poll);
  });
}

export function uniformLocations<K extends string>(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  names: readonly K[],
): Record<K, WebGLUniformLocation | null> {
  const locations = {} as Record<K, WebGLUniformLocation | null>;
  for (const name of names) locations[name] = gl.getUniformLocation(program, name);
  return locations;
}
