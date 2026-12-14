import { test, type Page } from "@playwright/test";

export type Tier = "hic" | "overlay" | "css";
export const MARKER = (tier: Tier) => `pk-tier-module:${tier}`;
/** A literal that sits in webgl/core/htmlStage.ts and nowhere else, and one line of the textured shader: the hic stage's own code. */
export const HTML_STAGE = "pk-html-stage";
export const SAMPLING = "textureLod(uTex, c / uView, uMip)";
/** Literals in the era stage's director and in an era's module (webgl/eras): the css tier must download neither. */
export const ERA_STAGE = "pk-era-stage:module";
export const ERA_MODULE = (id: string) => `pk-era-module:${id}`;

// What each project's browser is served on a plain visit (see playwright.config.ts).
export const SERVED: Record<string, Tier> = { "chrome-hic": "hic", "chrome-no-hic": "hic", firefox: "overlay", webkit: "overlay", css: "css" };
export const project = () => test.info().project.name;
export const served = () => SERVED[project()];

/** The css project asks for the css tier explicitly; every other project is served by its own headers. */
export function path(p = "/"): string {
  if (project() !== "css") return p;
  return `${p}${p.includes("?") ? "&" : "?"}tier=css`;
}

/** Bodies of every script the page loads, keyed by URL. */
export function collectScripts(page: Page) {
  const bodies = new Map<string, Promise<string>>();
  page.on("response", (res) => {
    if (res.request().resourceType() === "script" || /\.js(\?|$)/.test(res.url())) {
      bodies.set(res.url(), res.text().catch(() => ""));
    }
  });
  return async () => [...bodies.entries()].map(async ([url, body]) => ({ url, body: await body }));
}

export async function allScripts(read: () => Promise<Promise<{ url: string; body: string }>[]>) {
  return Promise.all(await read());
}
