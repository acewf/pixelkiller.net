/**
 * The hand-over's cube program (spec #28, 3.2; #35): the shaders, the subdivided cube they bend into each piece's form,
 * and the two instance buffers (the hand-over's pair, and an era's own cubes). Its own chunk, fetched with the
 * director's programs at mount.
 */
import { linkProgram, uniformLocations } from "../core/program";
import { morphCube, MORPH, MORPH_SEGMENTS, UNIT_CUBE_STRIDE, VOXEL } from "../glsl/voxel";
import { CAMERA_GLSL } from "./camera";
import { SAFETY_GLSL } from "./floor";
import { RAMP_GLSL } from "./ramps";
import { STRIDE } from "./voxels";

const ATTRIBUTES = [3, 3, 3, 3, 3, 3, 3, 3, 4, 2, 4] as const;

/**
 * A cube's place. An era's own cubes (`uBurst`: the Gamesys win, Undrd's chips) are placed, sized and coloured by its
 * script, keep their form, and tumble. A hand-over's cube is drawn only between its two times (at rest at either end
 * the floor pass draws its piece); the cloud turns as it crosses and keeps clear of the text column; slabs and tiles
 * become cubes in the air, and they make whole turns, so they are square again on landing. Its form runs from its
 * piece's to a cube by 0.4 of its flight and from a cube to its landing piece's from 0.6, normals with it; it flashes as
 * it lets go and again as it lands, each flash rising fast and dying on an ease-out (cubic), gone before the piece
 * is at rest at either end (so the floor's piece takes over from an unlit cube, with no cut); a piece that
 * several cubes leave splits as they part (each shrinking to its share), and several cubes that land on one piece
 * merge as they meet. (No comments in the GLSL: they would ship in the chunk.)
 */
const VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aUv;
layout(location=3) in vec3 iPA;
layout(location=4) in vec3 iSA;
layout(location=5) in vec3 iPB;
layout(location=6) in vec3 iSB;
layout(location=7) in vec3 iCA;
layout(location=8) in vec3 iFA;
layout(location=9) in vec3 iFB;
layout(location=10) in vec3 iCB;
layout(location=11) in vec4 iSeed;
layout(location=12) in vec2 iT;
layout(location=13) in vec4 iK;
${CAMERA_GLSL}
${VOXEL}
${MORPH}
float pkOut(float x){ x = 1.0 - clamp(x, 0.0, 1.0); return 1.0 - x * x * x; }
uniform float uH, uTime, uLift, uBias, uBurst;
out vec3 vN, vW, vCol; out vec2 vLocal; out float vFlash, vEdge;
const float PI = 3.14159265, TAU = 6.28318531;
void main(){
  vec3 axis = normalize(iSeed.yzw - 0.5 + vec3(0.0, 1e-3, 0.0));
  vec3 p, scl, NA, NB, q, nq; float ang, mA = 1.0, mB = 0.0;
  vec3 PA = pkShape(aPos, aNor, iK.x, NA), PB = pkShape(aPos, aNor, iK.y, NB);
  if (uBurst > 0.5) {
    p = iPA; scl = iSA; vCol = iCA; vFlash = 0.0;
    ang = uTime * (2.0 + 5.0 * iSeed.w) + iSeed.x * 6.0;
  } else {
    if (!(uH > iT.x && uH < iT.y)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float t = clamp((uH - iT.x - iSeed.x * 0.06) / max(iT.y - iT.x - 0.06, 0.02), 0.0, 1.0);
    float et = t * t * (3.0 - 2.0 * t), arc = sin(PI * t), air = pow(arc, 0.85);
    float a0 = iSeed.z * TAU + (t - 0.5) * 2.2;
    vec3 dir = vec3(cos(a0), 0.0, sin(a0));
    float spread = (0.4 + 1.9 * iSeed.w) * uLift * (1.0 - 0.6 * uBias * max(dot(dir, -uR), 0.0));
    p = mix(iPA, iPB, et) + (dir * spread + vec3(0.0, (1.0 + 2.3 * iSeed.y) * uLift, 0.0)) * air;
    p.y += 0.1 * arc * sin(uTime * (0.7 + iSeed.x) + iSeed.z * 30.0);
    scl = mix(iSA * mix(1.0, pow(iK.z, -0.3333), smoothstep(0.0, 0.3, t)), iSB * mix(pow(iK.w, -0.3333), 1.0, smoothstep(0.7, 1.0, t)), et);
    scl = mix(scl, vec3(max(max(scl.x, scl.y), scl.z)), 0.85 * arc) * (1.0 - 0.16 * arc);
    ang = (1.0 + floor(iSeed.x * 2.99)) * TAU * et + arc * 0.5 * sin(uTime * (0.5 + iSeed.w) + iSeed.y * 20.0);
    vCol = mix(mix(iCA, iFA, smoothstep(0.0, 0.14, t)), mix(iFB, iCB, smoothstep(0.86, 1.0, t)), smoothstep(0.38, 0.62, t));
    vFlash = smoothstep(0.0, 0.03, t) * (1.0 - pkOut((t - 0.03) / 0.11)) + smoothstep(0.84, 0.94, t) * (1.0 - pkOut((t - 0.94) / 0.06));
    mA = 1.0 - smoothstep(0.0, 0.4, t); mB = smoothstep(0.6, 1.0, t);
  }
  q = aPos + (PA - aPos) * mA + (PB - aPos) * mB;
  nq = normalize(aNor + (NA - aNor) * mA + (NB - aNor) * mB);
  vec3 w = p + pkRot(q * scl, axis, ang);
  vN = pkRot(normalize(nq / max(scl, vec3(1e-4))), axis, ang);
  vEdge = 0.32 * (1.0 - max(mA * step(0.5, iK.x), mB * step(0.5, iK.y)));
  vW = w;
  vLocal = aUv;
  gl_Position = pkClip(w);
}`;

/**
 * A cube's colour: three tones by face, as on the cube and on the bosses, so a cube at rest matches the object it came
 * from; a lit edge; a flash as it lets go and lands; and behind text it goes back to the ground's colour (a dark era's
 * tint, or the ramp's), as every era layer does.
 */
const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN, vW, vCol; in vec2 vLocal; in float vFlash, vEdge;
out vec4 o;
${CAMERA_GLSL}
${VOXEL}
${SAFETY_GLSL}
${RAMP_GLSL}
uniform vec3 uFlash, uTint;
void main(){
  vec3 n = normalize(vN);
  vec3 col = vCol * (pkFaceTone(n) + 0.06);
  col += vCol * pow(1.0 - max(dot(n, normalize(uCam - vW)), 0.0), 3.0) * 0.3;
  col = pkLitEdge(col, vCol, vLocal, vEdge);
  col = pkVoxelFlash(col, vFlash, uFlash);
  vec2 fc = gl_FragCoord.xy;
  float lite;
  vec3 ground = pkGroundAt(fc, 0.0, lite) + uTint * (1.0 - lite);
  o = vec4(mix(col, ground, max(0.82 * pkTextSide(fc), 0.93 * pkUnderText(fc))), 1.0);
}`;

const UNIFORMS = [
  "uCam", "uR", "uU", "uF", "uShift", "uRes", "uH", "uTime", "uLift", "uBias", "uBurst",
  "uFlash", "uTint", "uSafe", "uText", "uPx", "uBand", "uRamp",
] as const;
export type VoxelUniform = (typeof UNIFORMS)[number];

export interface VoxelPass {
  program: WebGLProgram;
  at: Record<VoxelUniform, WebGLUniformLocation | null>;
  /** Uploads a filled pair. */
  load(data: Float32Array): void;
  /** Draws `count` cubes; the program is bound and its uniforms set by the caller. */
  draw(count: number): void;
  /** Uploads and draws an era's own cubes (the burst) from their own buffer, with `uBurst` set by the caller. */
  drawBurst(data: Float32Array, count: number): void;
  dispose(): void;
}

/** Links the cube program and builds its buffers. Null when it fails or the context goes. */
export async function createVoxelPass(gl: WebGL2RenderingContext, signal?: AbortSignal): Promise<VoxelPass | null> {
  const program = await linkProgram(gl, VERTEX, FRAGMENT, "era voxels", signal);
  if (!program || gl.isContextLost()) return null;
  const at = uniformLocations(gl, program, UNIFORMS);
  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, morphCube(), gl.STATIC_DRAW);
  /** A vertex array over the shared cube and an instance buffer of its own. */
  const instanced = () => {
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, UNIT_CUBE_STRIDE, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, UNIT_CUBE_STRIDE, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, UNIT_CUBE_STRIDE, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    ATTRIBUTES.forEach((size, i) => {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribPointer(3 + i, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
      gl.vertexAttribDivisor(3 + i, 1);
      offset += size;
    });
    gl.bindVertexArray(null);
    return { vao, buffer };
  };
  const pair = instanced();
  const burst = instanced();
  const draw = (set: { vao: WebGLVertexArrayObject }, count: number) => {
    gl.bindVertexArray(set.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36 * MORPH_SEGMENTS * MORPH_SEGMENTS, count);
    gl.bindVertexArray(null);
  };
  return {
    program,
    at,
    load(data) {
      gl.bindBuffer(gl.ARRAY_BUFFER, pair.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    },
    draw: (count) => draw(pair, count),
    drawBurst(data, count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, burst.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * STRIDE), gl.DYNAMIC_DRAW);
      draw(burst, count);
    },
    dispose() {
      if (gl.isContextLost()) return;
      gl.deleteProgram(program);
      for (const set of [pair, burst]) {
        gl.deleteVertexArray(set.vao);
        gl.deleteBuffer(set.buffer);
      }
      gl.deleteBuffer(mesh);
    },
  };
}
