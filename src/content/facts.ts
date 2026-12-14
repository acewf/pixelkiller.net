import { intro, kill } from "@/motion/tokens";
import { CELL_COUNT, career, hollowCells } from "./career";

/** Figures the Craft copy quotes. Each is computed from code, so the copy cannot drift from the build. */
export type CraftFactKey = "cells" | "projects" | "hollow" | "introMin" | "introCap" | "killFirst" | "killLater";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export const CRAFT_FACTS: Record<CraftFactKey, string> = {
  cells: String(CELL_COUNT),
  projects: String(career.projects.length),
  hollow: String(hollowCells(career).length),
  introMin: seconds(intro.min),
  introCap: seconds(intro.cap),
  killFirst: seconds(kill.first),
  killLater: seconds(kill.later),
};

export const isCraftFactKey = (key: string): key is CraftFactKey => Object.hasOwn(CRAFT_FACTS, key);

/** Replaces `{key}` tokens with their figures. Throws on an unknown key. */
export function fillFacts(text: string): string {
  return text.replace(/\{([^{}]*)\}/g, (_, key: string) => {
    if (!isCraftFactKey(key)) throw new Error(`[content] unknown craft fact "{${key}}"`);
    return CRAFT_FACTS[key];
  });
}
