/**
 * The voxel: one unit cube and the lighting every cube on the site shares. The kill transition
 * (renderers/pixelKill) and the eras' hand-over (eras/voxels) are two renderers on two canvases, so
 * they cannot share a buffer, but they draw the same cube with the same three tones, lit edge and
 * flash: a tone changes here, once.
 */

/** Bytes per vertex of `unitCube()`: position, normal, face-local uv. */
export const UNIT_CUBE_STRIDE = 32;
/** Vertices in `unitCube()`: six faces of two triangles. */
export const UNIT_CUBE_VERTICES = 36;

/** Each face: its outward normal, then the two edges (u, v) whose cross product is that normal. */
const FACES = [
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
] as const;
/** Two counter-clockwise triangles of a face, in its (u, v) coordinates. */
const QUAD = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const;

/**
 * A unit cube centred on the origin: 36 vertices of eight floats (position, outward normal, and the
 * face-local uv in 0..1, which the lit edge reads). Triangles wind counter-clockwise seen from outside.
 */
export function unitCube(): Float32Array {
  const out = new Float32Array(UNIT_CUBE_VERTICES * 8);
  let k = 0;
  for (const [n, u, v] of FACES) {
    for (const [a, b] of QUAD) {
      for (let i = 0; i < 3; i++) out[k++] = n[i] * 0.5 + u[i] * a + v[i] * b;
      for (let i = 0; i < 3; i++) out[k++] = n[i];
      out[k++] = a + 0.5;
      out[k++] = b + 0.5;
    }
  }
  return out;
}

/** Segments along each edge of `morphCube()`'s faces: enough for a blob or a disc to read round. */
export const MORPH_SEGMENTS = 4;

/**
 * The same unit cube with each face cut into `n` x `n` quads (36 n² vertices, laid out as `unitCube()`'s, the uv
 * running 0..1 across the whole face), so the era voxels can bend it into other forms (`MORPH`) in the vertex shader.
 * The kill keeps the plain cube.
 */
export function morphCube(n = MORPH_SEGMENTS): Float32Array {
  const out = new Float32Array(36 * n * n * 8);
  let k = 0;
  for (const [nr, u, v] of FACES)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        for (const [a, b] of QUAD) {
          const s = (i + a + 0.5) / n;
          const t = (j + b + 0.5) / n;
          for (let c = 0; c < 3; c++) out[k++] = nr[c] * 0.5 + u[c] * (s - 0.5) + v[c] * (t - 0.5);
          for (let c = 0; c < 3; c++) out[k++] = nr[c];
          out[k++] = s;
          out[k++] = t;
        }
  return out;
}

/**
 * The forms a piece can take, as ids (an era names them with `VoxShape`): 0 a box, 1 a rounded box, 2 a blob (a
 * sphere), 3 a disc (a cylinder on the vertical), 4 a wedge (its top falling to nothing at +x). `pkShape(q, n, id, N)`
 * moves a point `q` of `morphCube()` (face normal `n`) onto that form, and gives its normal in `N`.
 */
export const MORPH = /* glsl */ `
vec3 pkShape(vec3 q, vec3 n, float k, out vec3 N){
  N = n;
  if (k > 3.5) { if (n.y > 0.5) N = vec3(0.7071, 0.7071, 0.0); return vec3(q.x, (q.y + 0.5) * (0.5 - q.x) - 0.5, q.z); }
  if (k > 2.5) { vec2 d = q.xz; float m = max(abs(d.x), abs(d.y)); d *= m / max(length(d), 1e-5); if (abs(n.y) < 0.5) N = vec3(d.x, 0.0, d.y) * 2.0; return vec3(d.x, q.y, d.y); }
  if (k > 0.5) { float r = k > 1.5 ? 0.5 : 0.17; vec3 c = clamp(q, r - 0.5, 0.5 - r); N = normalize(q - c); return c + N * r; }
  return q;
}
`;

/**
 * `pkFaceTone(n)` alone (see `VOXEL`): the cube's canvas and the era stage's fold light the hero's cells with it too, so
 * the cube reads as one object from the hero to the eras and back to Contact.
 */
export const FACE_TONE = /* glsl */ `float pkFaceTone(vec3 n){
  vec3 w = n * n;
  return w.x * (n.x < 0.0 ? 0.63 : 0.30) + w.y * (n.y > 0.0 ? 0.92 : 0.16) + w.z * (n.z > 0.0 ? 0.39 : 0.24);
}
`;

/**
 * The shared GLSL, for vertex or fragment stages:
 * - `pkRot(v, axis, angle)`: rotation about a unit axis (Rodrigues);
 * - `pkFaceTone(n)`: the three tones by face, for a normal in a y-up frame: top 0.92, left (-x) 0.63,
 *   right (+z) 0.39, and their backs 0.16, 0.30 and 0.24 (the cube cells' and the bosses' family);
 * - `pkLitEdge(col, base, local, k)`: lights the rim of a face (`local` is its uv), toward `base` brightened;
 * - `pkVoxelFlash(col, flash, tint)`: the short flash as a cube lets go or lands.
 */
export const VOXEL = /* glsl */ `
vec3 pkRot(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
${FACE_TONE}vec3 pkLitEdge(vec3 col, vec3 base, vec2 local, float k){
  vec2 e = smoothstep(vec2(0.0), vec2(0.1), local) * smoothstep(vec2(0.0), vec2(0.1), 1.0 - local);
  return mix(col, base * 1.45 + 0.05, (1.0 - e.x * e.y) * k);
}
vec3 pkVoxelFlash(vec3 col, float flash, vec3 tint){ return mix(col, tint, flash * 0.7); }
`;
