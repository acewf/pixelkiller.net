/**
 * The era stage's mesh pass (#35): an era's object as meshes (models, src/webgl/assets), drawn after the floor in the
 * depth it wrote, so the mesh, the floor's objects and the cubes occlude each other; lit as the cubes are (glsl/voxel's
 * tones, a rim, the ground's colour behind text), and gated cell by cell as the floor's objects are (`pkPresent` on the
 * fragment's floor point), so an object loses exactly the pieces whose cubes leave and gains those that land. Rigid
 * parts move by the module's `meshPose()` matrices. Under a run of text on phones a mesh gives way to the ground
 * entirely, as the props do: it stands taller than the floor's objects, nearer the type.
 *
 * Its own chunk, imported by the director only once an era with a model loads: with it come the model reader and the
 * voxeliser (src/webgl/assets), so no era chunk carries them. A mesh is lit with the cubes' tones, the step between
 * them softened (a smooth curve bands under the hard one), and each part may have its own presence (`uGate`). Its
 * fragments are gated (so tested for depth late): the ground is read only where text or the kill's dip needs it, and
 * the director culls back faces.
 */
import { linkProgram, uniformLocations } from "../core/program";
import { VOXEL } from "../glsl/voxel";
import { PRESENCE_GLSL } from "./build";
import { CAMERA_GLSL, makeCamera, project, type Pose, type View } from "./camera";
import { SAFETY_GLSL } from "./floor";
import { RAMP_GLSL } from "./ramps";
import { fetchGlb, parseGlb, type GlbPart } from "../assets/glb";
import { voxelize } from "../assets/voxelize";
import type { EraMesh, EraModel, EraPiece, VoxShape } from "./types";

export { toEraMesh } from "../assets/glb";

/**
 * The models read this session, and their cuts: kept here (this chunk stays loaded across routes), so a stage mounted
 * again (Back from a project) has an era's model and pieces at once, and draws it settled rather than popping it in.
 */
const glbs = new Map<string, Promise<GlbPart[]>>();
const cuts = new WeakMap<readonly GlbPart[], Map<string, EraPiece[][]>>();
/** Models' bytes fetched ahead of their era's build (`prefetchGlb`), not read yet: `loadGlb` takes them. */
const bytes = new Map<string, Promise<ArrayBuffer>>();

/**
 * Fetches an era's model's bytes ahead of its build, without reading them: the read (`parseGlb`) is main-thread work,
 * and waits for `loadGlb`. Low priority for a model fetched on approach, the default for one needed now (docked).
 */
export function prefetchGlb(url: string, priority?: RequestPriority): void {
  if (glbs.has(url) || bytes.has(url)) return;
  const got = fetchGlb(url, priority);
  bytes.set(url, got);
  got.catch(() => bytes.get(url) === got && bytes.delete(url));
}

/** An era's model, fetched (or taken from `prefetchGlb`) and read once a session (a failed read is tried again next time). */
export function loadGlb(url: string): Promise<GlbPart[]> {
  let read = glbs.get(url);
  if (!read) {
    read = (bytes.get(url) ?? fetchGlb(url)).then(parseGlb);
    bytes.delete(url);
    glbs.set(url, read);
    read.catch(() => glbs.delete(url));
  }
  return read;
}

/** A part's gate point, which its pieces carry as `at`: only for a part gated at a point. */
const gateOf = (spec: EraModel) => (part: string) => {
  const g = spec.gates?.[part];
  return g && g !== "crossing" ? g : undefined;
};

/**
 * An era's model cut into its pieces for a cut (from 900 px up, or below): each `cut` group exactly its count, the
 * parts gated at a point carrying it. The director and the tests cut with this, so they cut the same. Cut once per
 * model and cut.
 */
export function cutModel(parts: readonly GlbPart[], spec: EraModel, narrow: boolean): EraPiece[][] {
  const gate = gateOf(spec);
  let byCut = cuts.get(parts);
  if (!byCut) cuts.set(parts, (byCut = new Map()));
  const key = `${spec.name}:${narrow}`;
  let cut = byCut.get(key);
  if (!cut) byCut.set(key, (cut = spec.cut.map((g) => voxelize(parts, { count: g.count[narrow ? 1 : 0], exact: true, parts: g.parts, gate }))));
  return cut;
}

/**
 * An era's model's cuts, baked: `public/models/eras/<name>.cuts.json`, cut by `cutModel` from the full-detail model
 * at build time (`npm run models:cuts`; src/webgl/eras/cuts.test.ts fails when a file drifts from a fresh cut), so no
 * page cuts a model on its main thread. Per cut (from 900 px up, then below), per `cut` group, a flat list of
 * `PIECE_FIELDS` numbers a piece: centre, size, colour, and its part's and form's index in `parts` and `shapes`. A
 * gate point (`at`) is not stored: it is the spec's, as `cutModel` gives it.
 */
export interface BakedCuts {
  model: string;
  parts: string[];
  shapes: VoxShape[];
  cuts: [wide: number[][], narrow: number[][]];
}
export const PIECE_FIELDS = 11;

/** Baked cuts as pieces, by cut (from 900 px up, below). Throws on a file that does not fit the spec. */
export function decodeCuts(baked: BakedCuts, spec: EraModel): [EraPiece[][], EraPiece[][]] {
  const gate = gateOf(spec);
  if (baked.model !== spec.name) throw new Error(`cuts: ${baked.model} is not ${spec.name}`);
  if (baked.cuts?.length !== 2) throw new Error(`cuts: ${spec.name} has ${baked.cuts?.length ?? 0} cuts, not 2`);
  const byCut = baked.cuts.map((groups, c) => {
    if (groups.length !== spec.cut.length) throw new Error(`cuts: ${spec.name} has ${groups.length} groups, not ${spec.cut.length}`);
    return groups.map((flat, g) => {
      if (flat.length % PIECE_FIELDS) throw new Error(`cuts: ${spec.name} has a broken group`);
      // A stale or partial file (the spec's counts changed since the bake) is not this model's cut.
      const want = spec.cut[g].count[c];
      if (flat.length / PIECE_FIELDS !== want) throw new Error(`cuts: ${spec.name} group ${g} has ${flat.length / PIECE_FIELDS} pieces, not ${want}`);
      const out: EraPiece[] = [];
      for (let i = 0; i < flat.length; i += PIECE_FIELDS) {
        const part = baked.parts[flat[i + 9]];
        const shape = baked.shapes[flat[i + 10]];
        if (part === undefined || shape === undefined) throw new Error(`cuts: ${spec.name} names a part or form it lacks`);
        const at = gate(part);
        out.push({ pos: [flat[i], flat[i + 1], flat[i + 2]], size: [flat[i + 3], flat[i + 4], flat[i + 5]], color: [flat[i + 6], flat[i + 7], flat[i + 8]], part, shape, ...(at ? { at } : {}) });
      }
      return out;
    });
  });
  return [byCut[0], byCut[1]];
}

const baked = new Map<string, Promise<[EraPiece[][], EraPiece[][]]>>();
/** Baked cuts fetched ahead of their era's build (`prefetchCuts`), not decoded yet: `loadCuts` takes them. */
const bakedRaw = new Map<string, Promise<BakedCuts>>();

const fetchCuts = (spec: EraModel, priority?: RequestPriority): Promise<BakedCuts> =>
  fetch(`/models/eras/${spec.name}.cuts.json`, priority && { priority }).then((r) =>
    r.ok ? (r.json() as Promise<BakedCuts>) : Promise.reject(new Error(`cuts: ${spec.name} ${r.status}`)),
  );

/** Fetches an era's model's baked cuts ahead of its build, as `prefetchGlb` its bytes: decoding them waits for `loadCuts`. */
export function prefetchCuts(spec: EraModel, priority?: RequestPriority): void {
  if (!spec.cut.length || baked.has(spec.name) || bakedRaw.has(spec.name)) return;
  const got = fetchCuts(spec, priority);
  bakedRaw.set(spec.name, got);
  got.catch(() => bakedRaw.get(spec.name) === got && bakedRaw.delete(spec.name));
}

/**
 * An era's model's baked cuts, fetched (or taken from `prefetchCuts`) and decoded once a session (a failed fetch is tried
 * again next time; the director then cuts the model itself). A model with no `cut` groups has nothing to fetch.
 */
export function loadCuts(spec: EraModel): Promise<[EraPiece[][], EraPiece[][]]> {
  if (!spec.cut.length) return Promise.resolve([[], []]);
  let read = baked.get(spec.name);
  if (!read) {
    read = (bakedRaw.get(spec.name) ?? fetchCuts(spec)).then((b) => decodeCuts(b, spec));
    bakedRaw.delete(spec.name);
    baked.set(spec.name, read);
    read.catch(() => baked.delete(spec.name));
  }
  return read;
}

/** A docked era's model fills this much of the dock's box, in whichever of its width and height binds first. */
export const DOCK_FILL = 0.7;
const boxes = new WeakMap<readonly GlbPart[], number[]>();

/**
 * A docked stage's screen (a project page), fitted to its era's model: the drawn parts' bounds, seen through the era's
 * pose, centred in the box and filling `DOCK_FILL` of it, whatever the model's size or height. The lens is shifted to
 * centre it, as the era stage's is, so the pose (its angle) is the era's own. Each model's bounds are read once.
 */
export function dockFit(parts: readonly GlbPart[], draw: readonly string[], pose: Pose, view: View): View {
  let b = boxes.get(parts);
  if (!b) {
    b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const part of parts)
      if (draw.includes(part.name))
        for (const { positions } of part.primitives)
          for (let i = 0; i < positions.length; i++) {
            const k = i % 3;
            b[k] = Math.min(b[k], positions[i]);
            b[k + 3] = Math.max(b[k + 3], positions[i]);
          }
    boxes.set(parts, b);
  }
  let fit: View = { ...view, shift: [0, 0] };
  // Perspective: a closer camera is not only a larger picture, so the scale is settled in a few passes.
  for (let pass = 0; pass < 4; pass++) {
    const cam = makeCamera(pose, fit);
    const xs: number[] = [];
    const ys: number[] = [];
    for (let c = 0; c < 8; c++) {
      const q = project(cam, fit, b[c & 1 ? 3 : 0], b[c & 2 ? 4 : 1], b[c & 4 ? 5 : 2]);
      xs.push(q.x);
      ys.push(q.y);
    }
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min((DOCK_FILL * view.width) / (x1 - x0), (DOCK_FILL * view.height) / (y1 - y0));
    // The box's centre on screen, back to the canvas's centre (NDC: x right, y up).
    const shift: [number, number] = [fit.shift[0] + 1 - (x0 + x1) / view.width, fit.shift[1] + (y0 + y1) / view.height - 1];
    fit = { ...fit, unit: fit.unit * (pass < 3 ? k : 1), shift };
  }
  return fit;
}

/** Rigid parts a mesh may have. */
export const MESH_PARTS = 16;

const VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec3 aCol;
layout(location=3) in float aPart;
${CAMERA_GLSL}
uniform mat4 uPose[${MESH_PARTS}];
out vec3 vN, vW, vCol;
// The part as a smooth float, not a flat int: a triangle's vertices share it, and a flat varying makes some drivers
// rewrite the vertex stream at every draw (the provoking vertex).
out float vPart;
void main(){
  vPart = aPart;
  mat4 m = uPose[int(aPart + 0.5)];
  vec4 w = m * vec4(aPos, 1.0);
  vW = w.xyz; vN = mat3(m) * aNor; vCol = aCol;
  gl_Position = pkClip(w.xyz);
}`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN, vW, vCol;
in float vPart;
out vec4 o;
${CAMERA_GLSL}
${VOXEL}
${SAFETY_GLSL}
${RAMP_GLSL}
${PRESENCE_GLSL}
uniform vec3 uTint;
uniform vec2 uGate[${MESH_PARTS}];
uniform vec4 uAt[${MESH_PARTS}];
uniform float uVin, uVout, uLight, uPulse, uGlow[${MESH_PARTS}];
float pkSoftTone(vec3 n){
  vec3 w = n * n;
  return w.x * mix(0.30, 0.63, smoothstep(0.45, -0.45, n.x)) + w.y * mix(0.16, 0.92, smoothstep(-0.45, 0.45, n.y)) + w.z * mix(0.24, 0.39, smoothstep(-0.45, 0.45, n.z));
}
void main(){
  int pi = int(vPart + 0.5);
  vec2 g = uGate[pi];
  vec4 a = uAt[pi];
  vec2 at = a.z > 1.5 ? round(vW.xz - 0.5) + 0.5 : a.z > 0.5 ? a.xy : vW.xz;
  if (pkPresent(at, min(uVin, g.x), max(uVout, g.y)) < 0.5) discard;
  vec3 n = normalize(gl_FrontFacing ? vN : -vN);
  vec3 col = vCol * (pkSoftTone(n) + 0.06) + vCol * pow(1.0 - max(dot(n, normalize(uCam - vW)), 0.0), 3.0) * 0.3;
  // A glowing part is unlit: its own colour at full strength, lifted toward white at its middle (a soft halo, no bloom),
  // scaled by the era's pulse.
  float e = uGlow[pi] * uPulse;
  if (e > 0.0) col = mix(col, vCol * 1.2 + (0.1 + 0.25 * max(dot(n, normalize(uCam - vW)), 0.0)) * e, min(e, 1.0));
  vec2 fc = gl_FragCoord.xy;
  float k = max(0.82 * pkTextSide(fc), pkUnderText(fc)), lite;
  if (k > 0.0 || uLight < 1.0) {
    vec3 ground = pkGroundAt(fc, 0.0, lite) + uTint * (1.0 - lite);
    col = mix(ground, mix(ground, col, uLight), 1.0 - k);
  }
  o = vec4(col, 1.0);
}`;

const UNIFORMS = ["uCam", "uR", "uU", "uF", "uShift", "uRes", "uPose", "uGate", "uAt", "uTint", "uVin", "uVout", "uLight", "uPulse", "uGlow", "uSafe", "uText", "uPx", "uBand", "uRamp"] as const;
export type MeshUniform = (typeof UNIFORMS)[number];

const IDENTITY = new Float32Array(MESH_PARTS * 16).map((_, i) => ((i % 16) % 5 === 0 ? 1 : 0));
const OPEN = new Float32Array(MESH_PARTS * 2).map((_, i) => (i % 2 ? 0 : 1));

/** A module's per-part floats, padded to every part with the defaults. */
const padded = (v: Float32Array, rest: Float32Array) => (v.length === rest.length ? v : Float32Array.from(rest, (x, i) => (i < v.length ? v[i] : x)));

export interface MeshSet {
  draw(i: number, pose: Float32Array | null, gate: Float32Array | null, pulse?: number): void;
  readonly count: number;
  dispose(): void;
}

export interface MeshPass {
  program: WebGLProgram;
  at: Record<MeshUniform, WebGLUniformLocation | null>;
  /**
   * Uploads an era's meshes, with each part's gate (`EraModel.gates`, in draw order): per fragment by default, at a
   * point, or at the floor's nearest grid crossing.
   */
  load(meshes: readonly EraMesh[], gates?: readonly (readonly [number, number] | "crossing" | undefined)[], glow?: readonly (number | undefined)[]): MeshSet;
  dispose(): void;
}

/** Links the mesh program. Null when it fails or the context goes. */
export async function createMeshPass(gl: WebGL2RenderingContext, signal?: AbortSignal): Promise<MeshPass | null> {
  const program = await linkProgram(gl, VERTEX, FRAGMENT, "era meshes", signal);
  if (!program || gl.isContextLost()) return null;
  const at = uniformLocations(gl, program, UNIFORMS);
  return {
    program,
    at,
    load(meshes, gates = [], glow = []) {
      const glows = Float32Array.from({ length: MESH_PARTS }, (_, i) => glow[i] ?? 0);
      const ats = new Float32Array(MESH_PARTS * 4);
      gates.forEach((g, i) => ats.set(g === "crossing" ? [0, 0, 2, 0] : g ? [g[0], g[1], 1, 0] : [0, 0, 0, 0], i * 4));
      const sets = meshes.map((m) => {
        const vao = gl.createVertexArray();
        const buffers: WebGLBuffer[] = [];
        const n = m.positions.length / 3;
        gl.bindVertexArray(vao);
        const attr = (loc: number, data: ArrayBufferView, size: number, type: number) => {
          const b = gl.createBuffer()!;
          buffers.push(b);
          gl.bindBuffer(gl.ARRAY_BUFFER, b);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, type, false, 0, 0);
        };
        attr(0, m.positions, 3, gl.FLOAT);
        attr(1, m.normals, 3, gl.FLOAT);
        attr(2, m.colors, 3, gl.FLOAT);
        // As floats: a one-byte attribute is converted on some drivers at every draw.
        attr(3, Float32Array.from(m.parts ?? new Uint8Array(n)), 1, gl.FLOAT);
        gl.bindVertexArray(null);
        return { vao, buffers, n };
      });
      return {
        count: sets.length,
        draw(i, pose, gate, pulse = 1) {
          const s = sets[i];
          gl.uniformMatrix4fv(at.uPose, false, pose ? padded(pose, IDENTITY) : IDENTITY);
          gl.uniform2fv(at.uGate, gate ? padded(gate, OPEN) : OPEN);
          gl.uniform4fv(at.uAt, ats);
          gl.uniform1fv(at.uGlow, glows);
          gl.uniform1f(at.uPulse, pulse);
          gl.bindVertexArray(s.vao);
          gl.drawArrays(gl.TRIANGLES, 0, s.n);
          gl.bindVertexArray(null);
        },
        dispose() {
          if (gl.isContextLost()) return;
          for (const s of sets) {
            gl.deleteVertexArray(s.vao);
            for (const b of s.buffers) gl.deleteBuffer(b);
          }
        },
      };
    },
    dispose() {
      if (!gl.isContextLost()) gl.deleteProgram(program);
    },
  };
}
