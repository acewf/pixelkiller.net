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
