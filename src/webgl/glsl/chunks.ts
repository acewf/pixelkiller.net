import { ease } from "../../motion/tokens";

/** 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT). Defines `float snoise(vec3)`. */
export const SIMPLEX_NOISE_3D = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
`;

/** Soft round point, additive: expects `vCol` and `vA` from the vertex stage. */
export const SOFT_POINT_FRAGMENT = /* glsl */ `#version 300 es
precision mediump float;
in vec3 vCol;
in float vA;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = dot(c, c);
  if (d > 1.0) discard;
  float a = 1.0 - d;
  a *= a;
  o = vec4(vCol * vA * a, 1.0);
}`;


const glslFloat = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));
const glslBezier = (b: readonly number[]) => `vec4(${b.map(glslFloat).join(", ")})`;

/**
 * The motion tokens' easings (src/motion/tokens.ts) for shaders. Defines
 * `pkEaseOut`, `pkEaseIn`, `pkEaseInOut` and `pkEaseSnap`, each taking a
 * progress in [0, 1], and `pkBezier(vec4, float)` for any other curve. The
 * curve constants are generated from the TypeScript tokens, so they cannot
 * drift (chunks.test.ts checks the constants; the solver is the same Newton
 * iteration as `bezier()` in tokens.ts, but no test runs it on a GPU).
 */
export const EASING = /* glsl */ `
const vec4 PK_EASE_OUT = ${glslBezier(ease.out)};
const vec4 PK_EASE_IN = ${glslBezier(ease.in)};
const vec4 PK_EASE_INOUT = ${glslBezier(ease.inout)};
const vec4 PK_EASE_SNAP = ${glslBezier(ease.snap)};
float pkBezier(vec4 c, float x){
  x = clamp(x, 0.0, 1.0);
  float t = x;
  for (int i = 0; i < 6; i++) {
    float u = 1.0 - t;
    float err = 3.0*c.x*u*u*t + 3.0*c.z*u*t*t + t*t*t - x;
    float slope = 3.0*c.x*u*u + 6.0*(c.z - c.x)*u*t + 3.0*(1.0 - c.z)*t*t;
    if (abs(slope) < 1e-5) break;
    t = clamp(t - err / slope, 0.0, 1.0);
  }
  float u = 1.0 - t;
  return 3.0*c.y*u*u*t + 3.0*c.w*u*t*t + t*t*t;
}
float pkEaseOut(float x){ return pkBezier(PK_EASE_OUT, x); }
float pkEaseIn(float x){ return pkBezier(PK_EASE_IN, x); }
float pkEaseInOut(float x){ return pkBezier(PK_EASE_INOUT, x); }
float pkEaseSnap(float x){ return pkBezier(PK_EASE_SNAP, x); }
`;

/**
 * Hash grain in [0, 1): `pkGrain(fragCoord, time)`. `time` is stepped at 12 fps
 * like the page's grain layer, so the scene's grain flickers in step with it.
 */
export const GRAIN = /* glsl */ `
float pkHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float pkGrain(vec2 fragCoord, float time){ return pkHash(fragCoord + mod(floor(time * 12.0), 256.0) * 7.13); }
`;

/**
 * Anti-aliased grid line for `q` in cell units: 1 on the line, 0 between,
 * about one pixel wide at any distance. `pkGridLine(q)` puts the lines on the
 * half-integers, so cells centred on whole numbers sit between them.
 */
export const GRID_LINE = /* glsl */ `
float pkGridLine(vec2 q){
  vec2 g = abs(fract(q) - 0.5) / fwidth(q);
  return 1.0 - min(min(g.x, g.y), 1.0);
}
`;

/**
 * Soft rectangular mask for up to four safe zones in NDC (x0, y0, x1, y1): 1
 * inside any rectangle, easing to 0 over a few percent of the viewport outside
 * it. `pkSafeMask(ndc, uSafe)` with `uniform vec4 uSafe[4]`; unused slots sit off-screen.
 */
export const SAFE_ZONE = /* glsl */ `
float pkSafeMask(vec2 ndc, vec4 zones[4]){
  vec2 e = vec2(0.07, 0.09);
  float m = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 r = zones[i];
    float sx = smoothstep(r.x - e.x, r.x + e.x, ndc.x) * (1.0 - smoothstep(r.z - e.x, r.z + e.x, ndc.x));
    float sy = smoothstep(r.y - e.y, r.y + e.y, ndc.y) * (1.0 - smoothstep(r.w - e.y, r.w + e.y, ndc.y));
    m = max(m, sx * sy);
  }
  return m;
}
`;

/**
 * Signed distances and helpers for drawing on a floor in 2D (the era stage's line work and objects):
 * `sdBox(p, halfSize)`, `sdRound(p, halfSize, radius)`, `sdSeg(p, a, b)`, `sdStar(p, r, inner)` (five
 * points), `aa(d, w)` (1 inside, an anti-aliased edge `w` wide) and `rot2(angle)`.
 */
export const SDF = /* glsl */ `
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdRound(vec2 p, vec2 b, float r){ return sdBox(p, b - r) - r; }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float sdStar(vec2 p, float r, float rf){
  const vec2 k1 = vec2(0.809016994, -0.587785252), k2 = vec2(-0.809016994, -0.587785252);
  p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0); float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
float aa(float d, float w){ return 1.0 - smoothstep(-w, w, d); }
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;
