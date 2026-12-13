/**
 * The era stage's mesh pass (#35): an era's object as meshes (models, src/webgl/assets), drawn after the floor in the
 * depth it wrote, so the mesh, the floor's objects and the cubes occlude each other; lit as the cubes are (glsl/voxel's
 * tones, a rim, the ground's colour behind text), and gated cell by cell as the floor's objects are (`pkPresent` on the
 * fragment's floor point), so an object loses exactly the pieces whose cubes leave and gains those that land. Rigid
 * parts move by the module's `meshPose()` matrices.
 *
 * Its own chunk, imported by the director only once an era with meshes loads.
 */
import { linkProgram, uniformLocations } from "../core/program";
import { VOXEL } from "../glsl/voxel";
import { PRESENCE_GLSL } from "./build";
import { CAMERA_GLSL } from "./camera";
import { SAFETY_GLSL } from "./floor";
import { RAMP_GLSL } from "./ramps";
import type { EraMesh } from "./types";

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
void main(){
  mat4 m = uPose[int(aPart + 0.5)];
  vec4 w = m * vec4(aPos, 1.0);
  vW = w.xyz; vN = mat3(m) * aNor; vCol = aCol;
  gl_Position = pkClip(w.xyz);
}`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN, vW, vCol;
out vec4 o;
${CAMERA_GLSL}
${VOXEL}
${SAFETY_GLSL}
${RAMP_GLSL}
${PRESENCE_GLSL}
uniform vec3 uTint;
uniform float uVin, uVout, uLight;
void main(){
  if (pkPresent(vW.xz, uVin, uVout) < 0.5) discard;
  vec3 n = normalize(gl_FrontFacing ? vN : -vN);
  vec3 col = vCol * (pkFaceTone(n) + 0.06) + vCol * pow(1.0 - max(dot(n, normalize(uCam - vW)), 0.0), 3.0) * 0.3;
  vec2 fc = gl_FragCoord.xy;
  float lite;
  vec3 ground = pkGroundAt(fc, 0.0, lite) + uTint * (1.0 - lite);
  col = mix(ground, col, uLight);
  o = vec4(mix(col, ground, max(0.82 * pkTextSide(fc), 0.93 * pkUnderText(fc))), 1.0);
}`;

const UNIFORMS = ["uCam", "uR", "uU", "uF", "uShift", "uRes", "uPose", "uTint", "uVin", "uVout", "uLight", "uSafe", "uText", "uPx", "uBand", "uRamp"] as const;
export type MeshUniform = (typeof UNIFORMS)[number];

const IDENTITY = new Float32Array(MESH_PARTS * 16).map((_, i) => (i % 16) % 5 === 0 ? 1 : 0);

export interface MeshSet {
  draw(i: number, pose: Float32Array | null): void;
  readonly count: number;
  dispose(): void;
}

export interface MeshPass {
  program: WebGLProgram;
  at: Record<MeshUniform, WebGLUniformLocation | null>;
  /** Uploads an era's meshes. */
  load(meshes: readonly EraMesh[]): MeshSet;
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
    load(meshes) {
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
        attr(3, m.parts ?? new Uint8Array(n), 1, gl.UNSIGNED_BYTE);
        gl.bindVertexArray(null);
        return { vao, buffers, n };
      });
      return {
        count: sets.length,
        draw(i, pose) {
          const s = sets[i];
          gl.uniformMatrix4fv(at.uPose, false, pose ?? IDENTITY);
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
