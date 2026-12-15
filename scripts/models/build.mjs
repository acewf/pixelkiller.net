#!/usr/bin/env node
/**
 * `npm run models`: rebuilds every era model (#35) from its FreeCAD script and packs it as a glb in public/models/eras/.
 *
 * 1. freecadcmd runs scripts/models/freecad/build_all.py twice, at full quality and at the lower LOD, writing each
 *    era's parts as JSON meshes (one flat colour a primitive) to a temporary folder.
 * 2. Each mesh gets normals (smooth within a crease angle, split across it), shared vertices and indices.
 * 3. Each part becomes a named node, its positions quantised to int16 and its normals to int8 (KHR_mesh_quantization,
 *    the node's translation and uniform scale carrying the dequantisation), with its pivot and spin axis in `extras`.
 *    No textures, no Draco or meshopt: the site's parser (src/webgl/assets/glb.ts) needs no decoder.
 * 4. Budgets are checked (6k triangles and 80 kB gzipped an era at full quality; `BUDGET_FOR` raises an era's own) and
 *    manifest.json is written.
 *
 * Then `npm run models:cuts` bakes each model's pieces (<era>.cuts.json, read by the director instead of cutting the
 * model on the page): `npm test` fails until the baked pieces match the rebuilt models.
 *
 * Usage: node scripts/models/build.mjs [era ...]   (all eras by default; set FREECADCMD to override the binary)
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { Document, NodeIO } from "@gltf-transform/core";
import { KHRMeshQuantization } from "@gltf-transform/extensions";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = join(root, "public/models/eras");
const ERAS = ["undrd", "ledger", "square-enix", "gamesys", "nutri-ventures", "mobbit", "leo-burnett", "pkage", "novabase"];
const BUDGET = { tris: 6000, gzip: 80 * 1024 };
/**
 * An era's own budget, where the triangles buy detail the visitor sees. Leo Burnett's product shot is two hero objects
 * in one file (the trainer and the car it morphs into), each drawn alone: 9k triangles, the same 80 kB gzipped.
 */
const BUDGET_FOR = { "leo-burnett": { tris: 9000, gzip: BUDGET.gzip } };
const FREECAD = process.env.FREECADCMD ?? "/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd";

/** Where each era's file comes from, for LICENSES.md and the manifest: every model is original, built from its script. */
const SOURCE = (era) => ({
  source: `scripts/models/freecad/era_${era.replace(/-/g, "_")}.py (FreeCAD 1.1, built by npm run models)`,
  author: "Pixelkiller (original work for this site)",
  licence: "Own work: no third-party assets",
});

const eras = process.argv.slice(2).length ? process.argv.slice(2) : ERAS;

function runFreecad(quality, dir) {
  const fc = join(root, "scripts/models/freecad");
  execFileSync(FREECAD, ["-c", `exec(open(${JSON.stringify(join(fc, "build_all.py"))}).read())`], {
    env: { ...process.env, PK_DIR: fc, PK_OUT: dir, PK_QUALITY: quality, PK_ERAS: eras.join(",") },
    stdio: ["ignore", "inherit", "inherit"],
  });
}

/* ------------------------------------------------------------------ geometry */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * A primitive's points and triangles to indexed vertices with normals: points are welded by position, each corner's
 * normal is the area-weighted mean of the faces round its point within `crease` degrees of its own face, and corners
 * with the same point and normal share a vertex. Degenerate triangles are dropped.
 */
function shade(pos, tri, crease = 40) {
  const key = (i) => `${pos[i * 3].toFixed(5)},${pos[i * 3 + 1].toFixed(5)},${pos[i * 3 + 2].toFixed(5)}`;
  const weld = new Map();
  const pts = [];
  const id = [];
  for (let i = 0; i < pos.length / 3; i++) {
    const k = key(i);
    if (!weld.has(k)) {
      weld.set(k, pts.length);
      pts.push([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    }
    id.push(weld.get(k));
  }
  const faces = [];
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [id[tri[t]], id[tri[t + 1]], id[tri[t + 2]]];
    if (a === b || b === c || a === c) continue;
    const n = cross(sub(pts[b], pts[a]), sub(pts[c], pts[a]));
    const area = Math.hypot(...n);
    if (area < 1e-12) continue;
    faces.push({ v: [a, b, c], n: norm(n), w: area });
  }
  const round = new Map();
  faces.forEach((f, fi) => f.v.forEach((v) => (round.get(v) ?? round.set(v, []).get(v)).push(fi)));
  const cos = Math.cos((crease * Math.PI) / 180);
  const verts = new Map();
  const P = [];
  const N = [];
  const I = [];
  for (const f of faces) {
    for (const v of f.v) {
      let n = [0, 0, 0];
      for (const gi of round.get(v)) {
        const g = faces[gi];
        if (dot(g.n, f.n) >= cos) n = [n[0] + g.n[0] * g.w, n[1] + g.n[1] * g.w, n[2] + g.n[2] * g.w];
      }
      n = norm(n);
      const q = n.map((x) => Math.round(x * 127));
      const k = `${v}|${q}`;
      if (!verts.has(k)) {
        verts.set(k, P.length / 3);
        P.push(...pts[v]);
        N.push(...n);
      }
      I.push(verts.get(k));
    }
  }
  return { P, N, I };
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/* ------------------------------------------------------------------ packing */

function pack(model) {
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer = doc.createBuffer();
  const scene = doc.createScene(model.era);
  const materials = new Map();
  const material = (c) => {
    const k = c.map((x) => x.toFixed(4)).join(",");
    if (!materials.has(k))
      materials.set(k, doc.createMaterial(`c${materials.size}`).setBaseColorFactor([...c.map(toLinear), 1]).setMetallicFactor(0).setRoughnessFactor(1));
    return materials.get(k);
  };
  let tris = 0;
  for (const part of model.parts) {
    const prims = part.prims.map((p) => ({ ...shade(p.pos, p.tri, p.crease), color: p.color }));
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of prims)
      p.P.forEach((x, i) => {
        lo[i % 3] = Math.min(lo[i % 3], x);
        hi[i % 3] = Math.max(hi[i % 3], x);
      });
    const t = lo.map((x, k) => (x + hi[k]) / 2);
    const s = Math.max(...hi.map((x, k) => (x - lo[k]) / 2), 1e-6);
    const mesh = doc.createMesh(part.name);
    for (const p of prims) {
      const q = new Int16Array(p.P.length);
      p.P.forEach((x, i) => (q[i] = Math.max(-32767, Math.min(32767, Math.round(((x - t[i % 3]) / s) * 32767)))));
      const n = Int8Array.from(p.N, (x) => Math.round(x * 127));
      const idx = p.P.length / 3 > 65535 ? Uint32Array.from(p.I) : Uint16Array.from(p.I);
      tris += p.I.length / 3;
      mesh.addPrimitive(
        doc
          .createPrimitive()
          .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(q).setNormalized(true).setBuffer(buffer))
          .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(n).setNormalized(true).setBuffer(buffer))
          .setIndices(doc.createAccessor().setType("SCALAR").setArray(idx).setBuffer(buffer))
          .setMaterial(material(p.color)),
      );
    }
    if (process.env.PK_VERBOSE) console.log(`  ${part.name.padEnd(16)} ${prims.reduce((a, p) => a + p.I.length / 3, 0)} tris`);
    const extras = { pivot: part.pivot };
    if (part.axis) extras.axis = part.axis;
    scene.addChild(doc.createNode(part.name).setMesh(mesh).setTranslation(t).setScale([s, s, s]).setExtras(extras));
  }
  return { doc, tris };
}

async function main() {
  const tmp = mkdtempSync(join(tmpdir(), "pk-models-"));
  try {
    runFreecad("hi", tmp);
    runFreecad("lo", tmp);
    const io = new NodeIO().registerExtensions([KHRMeshQuantization]);
    const manifestPath = join(outDir, "manifest.json");
    const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { models: {} };
    let failed = false;
    for (const era of eras) {
      const entry = { ...SOURCE(era), date: new Date().toISOString().slice(0, 10), parts: [], files: {} };
      for (const [quality, file] of [["hi", `${era}.glb`], ["lo", `${era}.lo.glb`]]) {
        const model = JSON.parse(readFileSync(join(tmp, `${era}.${quality}.json`), "utf8"));
        const { doc, tris } = pack(model);
        const bytes = Buffer.from(await io.writeBinary(doc));
        writeFileSync(join(outDir, file), bytes);
        const gz = gzipSync(bytes, { level: 9 }).length;
        entry.parts = model.parts.map((p) => p.name);
        entry.files[quality] = { file, triangles: tris, bytes: bytes.length, gzip: gz };
        const budget = BUDGET_FOR[era] ?? BUDGET;
        const over = quality === "hi" && (tris > budget.tris || gz > budget.gzip);
        failed ||= over;
        console.log(`${file.padEnd(26)} ${String(tris).padStart(5)} tris ${(bytes.length / 1024).toFixed(1).padStart(6)} kB ${(gz / 1024).toFixed(1).padStart(6)} kB gz${over ? "  OVER BUDGET" : ""}`);
      }
      if (BUDGET_FOR[era]) entry.budget = { triangles: BUDGET_FOR[era].tris, gzipBytes: BUDGET_FOR[era].gzip };
      entry.lodRatio = +(entry.files.lo.triangles / entry.files.hi.triangles).toFixed(3);
      manifest.models[era] = entry;
    }
    manifest.budget = { trianglesPerEra: BUDGET.tris, gzipBytesPerEra: BUDGET.gzip };
    manifest.format = "glb 2.0, KHR_mesh_quantization (int16 positions, int8 normals), indexed, one flat-coloured primitive per colour, named node per part, extras.pivot and extras.axis; no textures, no Draco, no meshopt";
    manifest.models = Object.fromEntries(Object.entries(manifest.models).sort(([a], [b]) => ERAS.indexOf(a) - ERAS.indexOf(b)));
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    console.log("Now bake the models' pieces: npm run models:cuts");
    if (failed) {
      console.error("An era is over its budget.");
      process.exitCode = 1;
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

await main();
