/**
 * A glb reader for exactly the era models' subset (#35; scripts/models/build.mjs writes them): glTF 2.0 binary, one
 * scene of top-level named nodes (translation, rotation, uniform scale), each with one mesh of indexed triangle
 * primitives, a flat material colour each; POSITION as int16 and NORMAL as int8, both normalised
 * (KHR_mesh_quantization), or float; uint16 or uint32 indices. No textures, no skins, no Draco, no meshopt: no decoder
 * ships. Anything outside the subset throws, so a bad model fails loudly at load rather than drawing wrong.
 *
 * Each node comes out in world units (the dequantisation is in its transform), with its pivot and spin axis from
 * `extras`, so an era can turn a part (the spindle, the turntable) about its own axis.
 */
import type { Rgb } from "@/theme/eras";
import type { EraMesh, V3 } from "../eras/types";

/** One flat-coloured primitive of a part, in world units: indexed positions and unit normals, its colour in sRGB 0..1. */
export interface GlbPrimitive {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array | Uint32Array;
  color: Rgb;
}

/** A named part (a glTF node): what moves together. */
export interface GlbPart {
  name: string;
  /** The point it turns about, and its axis (unit), from the node's extras; the origin and none by default. */
  pivot: V3;
  axis?: V3;
  primitives: GlbPrimitive[];
}

const GLB = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const SUPPORTED = new Set(["KHR_mesh_quantization"]);
const SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const WIDTH: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 };

/* eslint-disable @typescript-eslint/no-explicit-any -- the glTF JSON is read field by field, as the spec lays it out */

function fail(why: string): never {
  throw new Error(`glb: ${why}`);
}

/** Reads an accessor as floats (normalised integers to -1..1 or 0..1) or, for indices, as integers. */
function read(gltf: any, bin: DataView, index: number, asIndex = false): Float32Array | Uint16Array | Uint32Array {
  const acc = gltf.accessors?.[index] ?? fail(`no accessor ${index}`);
  if (acc.sparse) fail("sparse accessors are not supported");
  const view = gltf.bufferViews?.[acc.bufferView] ?? fail(`accessor ${index} has no buffer view`);
  const width = WIDTH[acc.type] ?? fail(`accessor type ${acc.type}`);
  const size = SIZE[acc.componentType] ?? fail(`component type ${acc.componentType}`);
  const stride = view.byteStride || width * size;
  const base = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const n = acc.count * width;
  const out = asIndex ? (acc.componentType === 5125 ? new Uint32Array(n) : new Uint16Array(n)) : new Float32Array(n);
  const get = (o: number): number => {
    switch (acc.componentType) {
      case 5120: return acc.normalized ? Math.max(bin.getInt8(o) / 127, -1) : bin.getInt8(o);
      case 5121: return acc.normalized ? bin.getUint8(o) / 255 : bin.getUint8(o);
      case 5122: return acc.normalized ? Math.max(bin.getInt16(o, true) / 32767, -1) : bin.getInt16(o, true);
      case 5123: return acc.normalized ? bin.getUint16(o, true) / 65535 : bin.getUint16(o, true);
      case 5125: return bin.getUint32(o, true);
      default: return bin.getFloat32(o, true);
    }
  };
  for (let i = 0; i < acc.count; i++) for (let k = 0; k < width; k++) out[i * width + k] = get(base + i * stride + k * size);
  return out;
}

/** Rotates v by the unit quaternion q (x, y, z, w). */
function turn(q: readonly number[], v: V3): V3 {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Parses a glb of the era subset into its named parts, in world units. */
export function parseGlb(data: ArrayBuffer | ArrayBufferView): GlbPart[] {
  const bytes = ArrayBuffer.isView(data) ? data : new Uint8Array(data);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.byteLength < 20 || dv.getUint32(0, true) !== GLB) fail("not a glb");
  if (dv.getUint32(4, true) !== 2) fail("not glTF 2.0");
  let gltf: any = null;
  let bin: DataView | null = null;
  for (let o = 12; o + 8 <= Math.min(dv.getUint32(8, true), dv.byteLength); ) {
    const len = dv.getUint32(o, true);
    const type = dv.getUint32(o + 4, true);
    const chunk = new Uint8Array(dv.buffer, dv.byteOffset + o + 8, len);
    if (type === JSON_CHUNK) gltf = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === BIN_CHUNK) bin = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    o += 8 + len;
  }
  if (!gltf || !bin) fail("missing JSON or BIN chunk");
  const binView: DataView = bin;
  for (const ext of gltf.extensionsRequired ?? []) if (!SUPPORTED.has(ext)) fail(`required extension ${ext}`);
  const scene = gltf.scenes?.[gltf.scene ?? 0] ?? fail("no scene");
  return (scene.nodes as number[]).map((ni) => {
    const node = gltf.nodes[ni];
    if (node.children?.length) fail(`node ${node.name} has children`);
    if (node.matrix) fail(`node ${node.name} uses a matrix`);
    const t: V3 = node.translation ?? [0, 0, 0];
    const q: number[] = node.rotation ?? [0, 0, 0, 1];
    const sc: number[] = node.scale ?? [1, 1, 1];
    if (Math.abs(sc[0] - sc[1]) > 1e-6 || Math.abs(sc[0] - sc[2]) > 1e-6) fail(`node ${node.name} has a non-uniform scale`);
    const s = sc[0];
    const mesh = gltf.meshes?.[node.mesh] ?? fail(`node ${node.name} has no mesh`);
    const primitives = (mesh.primitives as any[]).map((pr): GlbPrimitive => {
      if ((pr.mode ?? 4) !== 4) fail("only triangles are supported");
      if (pr.indices === undefined) fail("only indexed primitives are supported");
      const pos = read(gltf, binView, pr.attributes.POSITION) as Float32Array;
      const nor = read(gltf, binView, pr.attributes.NORMAL) as Float32Array;
      for (let i = 0; i < pos.length; i += 3) {
        const p = turn(q, [pos[i] * s, pos[i + 1] * s, pos[i + 2] * s]);
        pos.set([p[0] + t[0], p[1] + t[1], p[2] + t[2]], i);
        const n = turn(q, [nor[i], nor[i + 1], nor[i + 2]]);
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        nor.set([n[0] / l, n[1] / l, n[2] / l], i);
      }
      const f = gltf.materials?.[pr.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
      return { positions: pos, normals: nor, indices: read(gltf, binView, pr.indices, true) as Uint16Array | Uint32Array, color: [toSrgb(f[0]), toSrgb(f[1]), toSrgb(f[2])] };
    });
    const ex = node.extras ?? {};
    return { name: node.name ?? `node${ni}`, pivot: ex.pivot ?? [0, 0, 0], ...(ex.axis ? { axis: ex.axis } : {}), primitives };
  });
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * The parts as one mesh for the era stage's mesh pass: non-indexed triangles with per-vertex colours, and each
 * vertex's rigid part index (its part's place in `parts`, at most 16). `parts` names them in that order.
 */
export function toEraMesh(parts: readonly GlbPart[]): { mesh: EraMesh; parts: string[] } {
  if (parts.length > 16) fail(`${parts.length} parts, at most 16`);
  let n = 0;
  for (const p of parts) for (const pr of p.primitives) n += pr.indices.length;
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const index = new Uint8Array(n);
  let v = 0;
  parts.forEach((p, pi) => {
    for (const pr of p.primitives)
      for (const i of pr.indices) {
        positions.set(pr.positions.subarray(i * 3, i * 3 + 3), v * 3);
        normals.set(pr.normals.subarray(i * 3, i * 3 + 3), v * 3);
        colors.set(pr.color, v * 3);
        index[v++] = pi;
      }
  });
  return { mesh: { positions, normals, colors, parts: index }, parts: parts.map((p) => p.name) };
}

/**
 * Fetches an era's model's bytes (`/models/eras/<era>.glb`, or `.lo.glb` for the lower LOD), for `parseGlb`. The caller
 * picks the priority: low for a model fetched ahead of its era, the default for one needed now.
 */
export async function fetchGlb(url: string, priority?: RequestPriority): Promise<ArrayBuffer> {
  const res = await fetch(url, priority && { priority });
  if (!res.ok) fail(`${url}: ${res.status}`);
  return res.arrayBuffer();
}
