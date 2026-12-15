#!/usr/bin/env node
/**
 * Computed-style diff: proves a CSS refactor changes nothing a browser renders. It loads the same pages from two
 * servers, a baseline and a candidate, and compares the computed style of every element and of its ::before and
 * ::after, property by property, in every configuration below (viewport, tier, motion, print). Hover and focus are
 * forced (CDP) on every link and button, and their subtree is compared under each.
 *
 *   node scripts/style-diff.mjs --base http://localhost:3500 --head http://localhost:3501 [--quick] [--noise noise.json]
 *   node scripts/style-diff.mjs --base URL --head URL --record-noise noise.json   (base against itself, twice)
 *
 * Exit 0 when nothing differs outside the noise file, 1 otherwise. Noise is what differs between two loads of the
 * SAME build: record it once with --record-noise, base vs base. Two kinds need none: a property a running animation
 * drives is skipped (its declarations are still compared), and transforms are equal within half a pixel.
 *
 * Elements are matched by their position in the tree (tag and index under each parent) and their id; a refactor that
 * only moves declarations between globals.css and class names keeps both. A class attribute is not a computed style,
 * so it is never compared.
 */
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1]?.startsWith("--") || all[i + 1] === undefined ? true : all[i + 1]]);
    return acc;
  }, []),
);
const BASE = args.base;
const HEAD = args["record-noise"] ? args.base : args.head;
if (!BASE || !HEAD) {
  console.error("usage: style-diff.mjs --base URL (--head URL | --record-noise FILE) [--quick] [--noise FILE] [--pages /,/work/x]");
  process.exit(2);
}
const noise = args.noise ? JSON.parse(readFileSync(args.noise, "utf8")) : {};
// An element property that moved between two loads of the same build in any configuration is noise in all of them: a
// per-load random offset (the grain) lands on other values each time, and one recording does not see them all.
noise["*"] = [...new Set(Object.values(noise).flat())];

/**
 * Transforms and box geometry carry sub-pixel jitter from animation clocks and from script that sizes an element each
 * frame (its children and its right / bottom follow): equal within half a pixel. A CSS change moves them by whole pixels.
 */
const JITTER =
  /^(transform|translate|rotate|scale|transform-origin|perspective-origin|width|height|inline-size|block-size|(min|max)-(width|height|inline-size|block-size)|top|right|bottom|left|inset(-(block|inline)(-(start|end))?)?)$/;
const near = (a, b) => {
  const na = a.match(/-?[\d.]+(e-?\d+)?/g), nb = b.match(/-?[\d.]+(e-?\d+)?/g);
  if (!na || !nb || na.length !== nb.length || a.replace(/-?[\d.]+(e-?\d+)?/g, "#") !== b.replace(/-?[\d.]+(e-?\d+)?/g, "#")) return false;
  return na.every((x, i) => Math.abs(Number(x) - Number(nb[i])) <= 0.5);
};

const VIEWPORTS = {
  desk: { width: 1440, height: 900 },
  laptop: { width: 1000, height: 800 },
  tablet: { width: 800, height: 1000 },
  phone: { width: 393, height: 852 },
  short: { width: 1440, height: 380 },
};
const TIERS = ["css", "overlay", "hic"];
/** Each configuration: a viewport, the tiers it runs in, and its media emulation. */
const CONFIGS = args.quick
  ? [
      { vp: "desk", tiers: TIERS },
      { vp: "phone", tiers: ["css", "overlay"] },
    ]
  : [
      { vp: "desk", tiers: TIERS },
      { vp: "laptop", tiers: TIERS },
      { vp: "tablet", tiers: TIERS },
      { vp: "phone", tiers: TIERS },
      { vp: "short", tiers: ["css", "overlay"] },
      { vp: "desk", tiers: ["css", "overlay"], reducedMotion: "reduce" },
      { vp: "phone", tiers: ["overlay"], reducedMotion: "reduce" },
      { vp: "desk", tiers: ["css"], media: "print" },
    ];

/** In the page: a key and a `prop:value` list for every element and its drawn pseudo-elements. */
function snapshot(rootSelector) {
  const out = {};
  // Elements that never render (script, style, template…) are left out of the index: the RSC payload is split into
  // a varying number of inline scripts, and counting them would shift every later sibling's key.
  const SILENT = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "LINK", "META"]);
  const keyOf = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const i = [...(e.parentElement?.children ?? [])].filter((c) => !SILENT.has(c.tagName)).indexOf(e);
      parts.push(`${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}:${i}`);
    }
    return parts.reverse().join(">");
  };
  // A property a running animation drives holds wherever its clock is at this load: skip it. The animation-*
  // declarations themselves are still compared, so a moved or lost animation is still caught.
  const kebab = (p) => p.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  const animated = (el, pseudo) => {
    const out = new Set();
    // Without `subtree`, getAnimations() leaves out the element's own ::before / ::after; with it, descendants come
    // too, so keep only the animations whose target is this element and whose pseudo-element is the one read.
    for (const a of el.getAnimations?.({ subtree: true }) ?? []) {
      // Running or paused: either way its value is wherever its clock stood at this load (a paused one too, once an
      // observer paused it mid-cycle). Only a finished, filled animation holds a fixed value, and that is compared.
      if (a.effect?.target !== el || (a.effect?.pseudoElement ?? null) !== pseudo || !["running", "paused"].includes(a.playState)) continue;
      // Keyframes name longhands (background-position-x) where the computed style may list the shorthand
      // (background-position): an animated longhand marks every shorthand above it too.
      for (const kf of a.effect.getKeyframes())
        for (const k of Object.keys(kf)) {
          let p = kebab(k);
          out.add(p);
          while (p.includes("-")) out.add((p = p.slice(0, p.lastIndexOf("-"))));
        }
    }
    return out;
  };
  const read = (cs, skip) => {
    const v = [];
    // Tailwind's registered --tw-* properties sit on every element and change with the utilities in use; they are
    // plumbing, and what they produce is compared in the real properties.
    for (let i = 0; i < cs.length; i++) if (!skip.has(cs[i]) && !cs[i].startsWith("--tw-")) v.push(cs[i] + ":" + cs.getPropertyValue(cs[i]));
    return v.join("\n");
  };
  // Transitions started by a forced state (or the last scroll) are jumped to their end: what is compared is where a
  // state settles, not where its tween happens to be. A style flush first starts any transition still pending.
  void document.documentElement.offsetHeight;
  for (const a of document.getAnimations()) if (a.constructor.name === "CSSTransition") a.finish();
  const roots = rootSelector ? [...document.querySelectorAll(rootSelector)] : [document.documentElement];
  for (const r of roots) {
    for (const el of [r, ...r.querySelectorAll("*")]) {
      if (el.closest("nextjs-portal, script, style, noscript, template")) continue;
      const k = keyOf(el);
      // A property the element's own style attribute sets is written by script (a scene's per-frame transform), not
      // by the stylesheet: skip it. Custom properties stay compared.
      const own = animated(el, null);
      const ALIAS = { width: "inline-size", height: "block-size", "min-width": "min-inline-size", "min-height": "min-block-size", "max-width": "max-inline-size", "max-height": "max-block-size" };
      for (let i = 0; i < (el.style?.length ?? 0); i++) {
        const p = el.style[i];
        if (p.startsWith("--")) continue;
        own.add(p);
        if (ALIAS[p]) own.add(ALIAS[p]);
      }
      out[k] = read(getComputedStyle(el), own);
      for (const p of ["::before", "::after"]) {
        const cs = getComputedStyle(el, p);
        if (cs.content && cs.content !== "none" && cs.content !== "normal") out[k + p] = read(cs, animated(el, p));
      }
    }
  }
  return out;
}

async function open(browser, base, path, cfg, tier) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[cfg.vp], reducedMotion: cfg.reducedMotion ?? "no-preference" });
  // The intro plays once per session: skip it, so both loads stand at the page's resting state.
  await ctx.addInitScript(() => {
    try {
      sessionStorage.setItem("pk-intro", "1");
    } catch {}
  });
  const page = await ctx.newPage();
  if (cfg.media) await page.emulateMedia({ media: cfg.media });
  const sep = path.includes("?") ? "&" : "?";
  await page.goto(`${base}${path}${sep}tier=${tier}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  // A key is the first sign of intent that starts the transition curtain's stage now, which the WebGL tiers otherwise
  // build seconds after the scene is up (curtain.ts holdCurtainAfterScene): both loads hold it when they settle.
  await page.keyboard.press("Shift");
  await page.waitForTimeout(1200);
  // Then until the enhancers have settled: no element added or removed and no attribute other than `style` changed for
  // 600 ms (a stage switches on with data-stage, a scene writes its per-frame values into style), at most 6 s more.
  await page.evaluate(
    () =>
      new Promise((done) => {
        let timer = setTimeout(finish, 600);
        const cap = setTimeout(finish, 6000);
        const mo = new MutationObserver((records) => {
          if (records.every((r) => r.type === "attributes" && r.attributeName === "style")) return;
          clearTimeout(timer);
          timer = setTimeout(finish, 600);
        });
        mo.observe(document, { subtree: true, childList: true, attributes: true });
        function finish() {
          mo.disconnect();
          clearTimeout(timer);
          clearTimeout(cap);
          done();
        }
      }),
  );
  return { ctx, page };
}

/** Compares two snapshots; returns the differing keys with their differing properties, noise removed. */
function compare(a, b, ignore) {
  const diffs = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[k] === b[k]) continue;
    if (!(k in a) || !(k in b)) {
      if (!ignore.has(`${k}|*`)) diffs.push({ key: k, missing: k in a ? "head" : "base" });
      continue;
    }
    const pa = Object.fromEntries(a[k].split("\n").map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)]));
    const pb = Object.fromEntries(b[k].split("\n").map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)]));
    const props = [...new Set([...Object.keys(pa), ...Object.keys(pb)])].filter(
      (p) =>
        // A property skipped on one side only (an animation running in one load and not yet in the other) is skipped.
        p in pa &&
        p in pb &&
        pa[p] !== pb[p] &&
        !ignore.has(`${k}|${p}`) &&
        !ignore.has(`*|${p}`) &&
        !(JITTER.test(p) && near(pa[p], pb[p])),
    );
    if (props.length) diffs.push({ key: k, props: props.map((p) => ({ p, base: pa[p], head: pb[p] })) });
  }
  return diffs;
}

/** Hover and focus-visible forced on each link and button; the subtree under each is compared. */
async function forcedStates(pa, pb, ignore, label) {
  const found = [];
  const sessions = await Promise.all([pa, pb].map((p) => p.context().newCDPSession(p)));
  for (const s of sessions) {
    await s.send("DOM.enable");
    await s.send("CSS.enable");
  }
  const nodes = await Promise.all(
    sessions.map(async (s) => {
      const { root } = await s.send("DOM.getDocument", { depth: -1 });
      return (await s.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "a, button, [role=button], summary, input" })).nodeIds;
    }),
  );
  if (nodes[0].length !== nodes[1].length) found.push({ key: `${label} interactive count`, props: [{ p: "count", base: nodes[0].length, head: nodes[1].length }] });
  const n = Math.min(nodes[0].length, nodes[1].length);
  for (const state of [["hover"], ["focus", "focus-visible"]]) {
    for (let i = 0; i < n; i++) {
      await Promise.all(sessions.map((s, j) => s.send("CSS.forcePseudoState", { nodeId: nodes[j][i], forcedPseudoClasses: state })));
      const [sa, sb] = await Promise.all(
        [pa, pb].map((p) =>
          p.evaluate(
            ([idx, fn]) => {
              const el = document.querySelectorAll("a, button, [role=button], summary, input")[idx];
              el.setAttribute("data-style-diff", "");
              const snap = new Function("return (" + fn + ")")()("[data-style-diff]");
              el.removeAttribute("data-style-diff");
              return snap;
            },
            [i, snapshot.toString()],
          ),
        ),
      );
      // A hovered link lights marks outside itself too (Roles rows and bars), but those are compared in the plain pass.
      for (const d of compare(sa, sb, ignore)) found.push({ ...d, key: `${label} :${state[0]} #${i} ${d.key}` });
      await Promise.all(sessions.map((s, j) => s.send("CSS.forcePseudoState", { nodeId: nodes[j][i], forcedPseudoClasses: [] })));
    }
  }
  return found;
}

const browser = await chromium.launch({ channel: "chrome" });
let pages = args.pages ? String(args.pages).split(",") : null;
if (!pages) {
  const probe = await browser.newPage();
  await probe.goto(`${BASE}/?tier=css`, { waitUntil: "networkidle" });
  const work = await probe.$$eval('a[href^="/work/"]', (as) => [...new Set(as.map((a) => a.getAttribute("href").split(/[?#]/)[0]))]);
  await probe.close();
  pages = ["/", ...(args.quick ? work.slice(0, 2) : work), "/no-such-page"];
}

const report = {};
let total = 0;
const recorded = {};
for (const cfg of CONFIGS) {
  for (const tier of cfg.tiers) {
    for (const path of pages) {
      const label = `${path} ${cfg.vp}${cfg.reducedMotion ? "-reduced" : ""}${cfg.media ? "-" + cfg.media : ""} ${tier}`;
      const ignore = new Set(noise[label] ?? []);
      for (const k of noise["*"] ?? []) ignore.add(k);
      const [A, B] = await Promise.all([open(browser, BASE, path, cfg, tier), open(browser, HEAD, path, cfg, tier)]);
      const [sa, sb] = await Promise.all([A.page.evaluate(snapshot, null), B.page.evaluate(snapshot, null)]);
      let diffs = compare(sa, sb, ignore);
      if (cfg.vp === "desk" && !cfg.media && !cfg.reducedMotion && (path === "/" || path === pages[1])) {
        diffs = diffs.concat(await forcedStates(A.page, B.page, ignore, label));
      }
      await Promise.all([A.ctx.close(), B.ctx.close()]);
      const keys = Object.keys(sa).length;
      if (args["record-noise"]) {
        recorded[label] = diffs.flatMap((d) => (d.missing ? [`${d.key}|*`] : d.props.map((p) => `${d.key}|${p.p}`)));
      }
      if (diffs.length) report[label] = diffs;
      total += diffs.length;
      console.log(`${diffs.length ? "DIFF" : "same"}  ${label}  (${keys} boxes${diffs.length ? `, ${diffs.length} differ` : ""})`);
    }
  }
}
await browser.close();

if (args["record-noise"]) {
  writeFileSync(args["record-noise"], JSON.stringify(recorded, null, 1));
  console.log(`noise recorded: ${Object.values(recorded).flat().length} element properties in ${args["record-noise"]}`);
  process.exit(0);
}
if (args.out) writeFileSync(args.out, JSON.stringify(report, null, 1));
for (const [label, diffs] of Object.entries(report)) {
  console.log(`\n== ${label}`);
  for (const d of diffs.slice(0, 12)) {
    if (d.missing) console.log(`  ${d.key}: missing in ${d.missing}`);
    else for (const p of d.props.slice(0, 6)) console.log(`  ${d.key}\n      ${p.p}: ${p.base}  ->  ${p.head}`);
  }
  if (diffs.length > 12) console.log(`  ... and ${diffs.length - 12} more`);
}
console.log(total ? `\n${total} differences` : "\nno differences");
process.exit(total ? 1 : 0);
