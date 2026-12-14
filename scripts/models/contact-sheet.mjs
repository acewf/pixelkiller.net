#!/usr/bin/env node
/**
 * Contact sheet of the era models (#35): each glb read by the site's own parser (src/webgl/assets/glb.ts), drawn by a
 * small WebGL viewer in headless Chrome (Playwright, system Chrome) with the cubes' flat three-tone light, from the
 * era camera's side and from a lower three-quarter, at full quality and at the lower LOD.
 *
 * Usage: node scripts/models/contact-sheet.mjs <out dir> [--pieces pieces.json] [era ...]
 * With --pieces (era -> EraPiece[], as src/webgl/assets/voxelize.ts cuts them), each era also shows its pieces as boxes.
 * Writes <out>/<era>.png per era and <out>/contact-sheet.png.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { parseGlb, toEraMesh } from "../../src/webgl/assets/glb.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const pi = args.indexOf("--pieces");
const piecesFile = pi >= 0 ? args.splice(pi, 2)[1] : null;
const [out, ...only] = args;
if (!out) throw new Error("usage: contact-sheet.mjs <out dir> [era ...]");
mkdirSync(out, { recursive: true });
const manifest = JSON.parse(readFileSync(join(root, "public/models/eras/manifest.json"), "utf8"));
const eras = only.length ? only : Object.keys(manifest.models);
/** The close-ups each era gets: groups of parts, each drawn alone. */
const FOCUS = {
  undrd: [["endmill", "collet", "holder", "coolant"]],
  ledger: [["button", "port", "side keys"]],
  "square-enix": [["climber", "bearer", "archer"], ["pillar se", "torch se", "relic"]],
  gamesys: [["lever"]],
  "nutri-ventures": [["critter-leaf"], ["critter-tuft", "critter-bud"]],
  mobbit: [["kiosk"], ["desk", "seats"]],
  "leo-burnett": [["trainer"], ["car", "wheel fl", "wheel fr", "wheel rl", "wheel rr"]],
  pkage: [["artist 06", "artist 13", "artist 14"], ["player", "progress"]],
  novabase: [["monitor", "screen", "progress", "back", "next"], ["coins", "chart"]],
};
const GROUND = { undrd: "#0b1114", ledger: "#0e0b1a", "square-enix": "#0a1230", gamesys: "#1c0607", "nutri-ventures": "#fff3d6", mobbit: "#14110a", "leo-burnett": "#ffe600", pkage: "#2a0026", novabase: "#eef2f7" };

/** Pieces as boxes (12 triangles each, slightly shrunk so the cuts show). */
function boxesOf(pieces) {
  const P = [];
  const N = [];
  const C = [];
  const faces = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
  for (const q of pieces) {
    const h = q.size.map((x) => Math.max(x / 2 - 0.004, 0.001));
    for (const [a, s] of faces) {
      const [b, c] = [(a + 1) % 3, (a + 2) % 3];
      const corner = (u, v) => {
        const p = [0, 0, 0];
        p[a] = q.pos[a] + s * h[a];
        p[b] = q.pos[b] + u * h[b];
        p[c] = q.pos[c] + v * h[c];
        return p;
      };
      const quad = s > 0 ? [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] : [corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1)];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        P.push(...quad[i]);
        const n = [0, 0, 0];
        n[a] = s;
        N.push(...n);
        C.push(...q.color);
      }
    }
  }
  const f = (a) => Buffer.from(new Float32Array(a).buffer).toString("base64");
  return { p: f(P), n: f(N), c: f(C), f: Buffer.from(new Uint8Array(P.length / 3)).toString("base64"), names: [], tris: P.length / 9, count: pieces.length };
}

const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const models = eras.map((era) => {
  const lod = ["hi", "lo"].map((q) => {
    const parts = parseGlb(readFileSync(join(root, "public/models/eras", manifest.models[era].files[q].file)));
    const { mesh, parts: names } = toEraMesh(parts);
    const focus = new Uint8Array(mesh.parts.length);
    mesh.parts.forEach((pi, i) => (focus[i] = 1 + (FOCUS[era] ?? []).findIndex((g) => g.includes(names[pi]))));
    return { p: b64(mesh.positions), n: b64(mesh.normals), c: b64(mesh.colors), f: b64(focus), names, tris: mesh.positions.length / 9 };
  });
  const pieces = piecesFile ? JSON.parse(readFileSync(piecesFile, "utf8"))[era] : null;
  if (pieces) lod.push(boxesOf(pieces));
  return { era, ground: GROUND[era] ?? "#111", lod, info: manifest.models[era], focus: FOCUS[era] ?? [] };
});

const page = /* html */ `<!doctype html><html><body style="margin:0;background:#050506;color:#ddd;font:12px ui-monospace,monospace">
<div id="sheet"></div>
<script>
const models = ${JSON.stringify(models)};
const f32 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };
const VS = \`#version 300 es
in vec3 p; in vec3 n; in vec3 c; uniform mat4 m; out vec3 vn; out vec3 vc; out vec3 vw;
void main(){ vn = n; vc = c; vw = p; gl_Position = m * vec4(p, 1.0); }\`;
const FS = \`#version 300 es
precision highp float; in vec3 vn; in vec3 vc; in vec3 vw; uniform vec3 eye; uniform vec3 side; out vec4 o;
void main(){
  vec3 nn = normalize(gl_FrontFacing ? vn : -vn);
  float tone = nn.y > 0.6 ? 0.92 : nn.y < -0.6 ? 0.3 : mix(0.39, 0.63, 0.5 - 0.5 * dot(normalize(nn.xz + 1e-4), normalize(side.xz)));
  tone = mix(tone, 0.92, smoothstep(0.35, 0.95, nn.y) * 0.6);
  vec3 col = vc * (tone + 0.06) + vc * pow(1.0 - max(dot(nn, normalize(eye - vw)), 0.0), 3.0) * 0.3;
  o = vec4(gl_FrontFacing ? col : vec3(1.0, 0.0, 1.0), 1.0);
}\`;
function mat(eye, at, fov, aspect, near, far) {
  const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], nz = (a) => { const l = Math.hypot(...a); return a.map(x => x / l); };
  const cr = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]], dt = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const z = nz(sub(eye, at)), x = nz(cr([0,1,0], z)), y = cr(z, x);
  const v = [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0, -dt(x,eye),-dt(y,eye),-dt(z,eye),1];
  const f = 1 / Math.tan(fov / 2), pr = [f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0];
  const o = new Array(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j*4+i] += pr[k*4+i] * v[j*4+k];
  return { m: o, x };
}
// One WebGL context draws every panel (a page may hold only a few), each copied out to its own 2D canvas.
const glc = document.createElement("canvas"); glc.width = 640; glc.height = 480;
const gl = glc.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true });
const sh = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(h); return h; };
const pg = gl.createProgram(); gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pg); gl.useProgram(pg);
function draw(canvas, lod, ground, yaw, pitch, group) {
  const made = [];
  const F = group ? Uint8Array.from(atob(lod.f), (ch) => ch.charCodeAt(0)) : null;
  const keep = (a) => (F ? a.filter((_, i) => F[Math.floor(i / 3)] === group) : a);
  const P = keep(f32(lod.p));
  for (const [name, data] of [["p", P], ["n", keep(f32(lod.n))], ["c", keep(f32(lod.c))]]) {
    const b = gl.createBuffer(); made.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const l = gl.getAttribLocation(pg, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
  }
  const lo = [1e9,1e9,1e9], hi = [-1e9,-1e9,-1e9];
  for (let i = 0; i < P.length; i++) { lo[i%3] = Math.min(lo[i%3], P[i]); hi[i%3] = Math.max(hi[i%3], P[i]); }
  const c = lo.map((v, k) => (v + hi[k]) / 2), r = Math.hypot(hi[0]-lo[0], hi[1]-lo[1], hi[2]-lo[2]) / 2;
  const d = r / Math.sin(0.35) * 1.02, eye = [c[0] + d*Math.cos(pitch)*Math.sin(yaw), c[1] + d*Math.sin(pitch), c[2] + d*Math.cos(pitch)*Math.cos(yaw)];
  const { m, x } = mat(eye, c, 0.7, canvas.width / canvas.height, d * 0.05, d * 4);
  gl.uniformMatrix4fv(gl.getUniformLocation(pg, "m"), false, m);
  gl.uniform3fv(gl.getUniformLocation(pg, "eye"), eye); gl.uniform3fv(gl.getUniformLocation(pg, "side"), x);
  const g = [1,3,5].map(i => parseInt(ground.slice(i, i+2), 16) / 255);
  gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(g[0], g[1], g[2], 1); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, P.length / 3);
  canvas.getContext("2d").drawImage(glc, 0, 0);
  made.forEach((b) => gl.deleteBuffer(b));
}
const sheet = document.getElementById("sheet");
for (const md of models) {
  const row = document.createElement("section"); row.id = "era-" + md.era; row.style.cssText = "padding:10px 12px;border-bottom:1px solid #222";
  const hiF = md.info.files.hi, loF = md.info.files.lo;
  row.innerHTML = '<div style="margin-bottom:6px"><b style="color:#fff">' + md.era + '</b> · ' + hiF.triangles + ' tris, ' + (hiF.gzip/1024).toFixed(1) + ' kB gz · LOD ' + loF.triangles + ' tris (' + Math.round(md.info.lodRatio*100) + '%) · parts: ' + md.lod[0].names.join(', ') + '</div>';
  const views = [[0, 0.62, 0.62, "era three-quarter", 0], [0, -0.75, 0.28, "low, other side", 0], [1, 0.62, 0.62, "lower LOD", 0]];
  (md.focus ?? []).forEach((g, i) => views.push([0, 0.5, 0.3, "close-up: " + g.join(", "), i + 1]));
  if (md.lod[2]) views.push([2, 0.62, 0.62, "pieces: " + md.lod[2].count + " (voxelize, exact)", 0]);
  for (const [li, yaw, pitch, label, group] of views) {
    const fig = document.createElement("figure"); fig.style.cssText = "display:inline-block;margin:0 8px 0 0";
    const cv = document.createElement("canvas"); cv.width = 640; cv.height = 480; cv.style.cssText = "width:640px;height:480px;display:block";
    fig.appendChild(cv); const cap = document.createElement("figcaption"); cap.textContent = label; fig.appendChild(cap); row.appendChild(fig);
    draw(cv, md.lod[li], md.ground, yaw, pitch, group);
  }
  sheet.appendChild(row);
}
document.body.dataset.ready = "1";
</script></body></html>`;

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu"] });
try {
  const tab = await browser.newPage({ viewport: { width: 3980, height: 600 }, deviceScaleFactor: 1 });
  const errors = [];
  tab.on("pageerror", (e) => errors.push(String(e)));
  await tab.setContent(page);
  await tab.waitForSelector("body[data-ready]", { timeout: 60000 });
  if (errors.length) throw new Error(errors.join("\n"));
  for (const { era } of models) await tab.locator(`#era-${era}`).screenshot({ path: join(out, `${era}.png`) });
  await tab.screenshot({ path: join(out, "contact-sheet.png"), fullPage: true });
  console.log(`contact sheet: ${join(out, "contact-sheet.png")}`);
} finally {
  await browser.close();
}
