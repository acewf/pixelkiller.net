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
float pkFaceTone(vec3 n){
  vec3 w = n * n;
  return w.x * (n.x < 0.0 ? 0.63 : 0.30) + w.y * (n.y > 0.0 ? 0.92 : 0.16) + w.z * (n.z > 0.0 ? 0.39 : 0.24);
}
vec3 pkLitEdge(vec3 col, vec3 base, vec2 local, float k){
  vec2 e = smoothstep(vec2(0.0), vec2(0.1), local) * smoothstep(vec2(0.0), vec2(0.1), 1.0 - local);
  return mix(col, base * 1.45 + 0.05, (1.0 - e.x * e.y) * k);
}
vec3 pkVoxelFlash(vec3 col, float flash, vec3 tint){ return mix(col, tint, flash * 0.7); }
`;
