import { kill } from "@/motion/tokens";
import { COST_LIMIT_MS, INTERVAL_LIMIT_MS } from "@/webgl/core/ladder";
import manifest from "../../public/models/eras/manifest.json";

/**
 * The budgets Practices 07 ("Budgets, not hopes") prints. Each figure is read from the code that holds it, or,
 * where no code constant exists, copied from the document that sets it and checked by budgets.test.ts.
 */

/** Spec #28 ("Chunk budgets"): the era stage's director and shared chunks, and each era's own chunk, gzipped. */
export const CHUNK_BUDGET_KB = { director: 6, era: 5 } as const;

/** scripts/models/build.mjs `BUDGET`: each era's model at full quality. budgets.test.ts reads the script. */
export const MODEL_BUDGET = { tris: 9000, gzipKb: 80 } as const;

/** e2e/tiers.spec.ts: cumulative layout shift when a wrong tier guess is corrected (`__cls` must be 0). */
export const LAYOUT_SHIFT = 0;

/** e2e/tiers.spec.ts ("ships only that tier's JS") and the footer receipt: no other version's code is downloaded. */
export const FALLBACK_KB = 0;

export type BudgetId = "kill-first" | "kill-later" | "draw" | "interval" | "era-chunk" | "era-model" | "shift" | "fallback";

export interface Budget {
  /** The numerals. */
  value: string;
  /** The unit after them, or empty. */
  unit: string;
  /** Where the number lives, so it can be checked. */
  source: string;
  /**
   * The measured figure, where a build or a test records one: `value` in the budget's unit and `share` of the budget
   * (0..1). Budgets with no recorded measurement print the budget alone.
   */
  actual?: { value: string; share: number };
}

const seconds = (ms: number) => (ms / 1000).toFixed(1);

/** The heaviest era model at full quality, gzipped, as scripts/models/build.mjs measured it into manifest.json. */
export const MODEL_GZIP_MAX = Math.max(...Object.values(manifest.models).map((m) => m.files.hi.gzip));

export const BUDGETS: Record<BudgetId, Budget> = {
  "kill-first": { value: seconds(kill.first), unit: "s", source: "motion/tokens.ts" },
  "kill-later": { value: seconds(kill.later), unit: "s", source: "motion/tokens.ts" },
  draw: { value: String(COST_LIMIT_MS), unit: "ms", source: "webgl/core/ladder.ts" },
  interval: { value: String(INTERVAL_LIMIT_MS), unit: "ms", source: "webgl/core/ladder.ts" },
  "era-chunk": { value: String(CHUNK_BUDGET_KB.era), unit: "kB", source: "chunk-budget spec" },
  "era-model": {
    value: String(MODEL_BUDGET.gzipKb),
    unit: "kB",
    source: "models/build.mjs",
    actual: { value: (MODEL_GZIP_MAX / 1024).toFixed(1), share: MODEL_GZIP_MAX / (MODEL_BUDGET.gzipKb * 1024) },
  },
  shift: { value: String(LAYOUT_SHIFT), unit: "", source: "e2e/tiers.spec.ts" },
  fallback: { value: String(FALLBACK_KB), unit: "kB", source: "e2e/tiers.spec.ts" },
};

/** Figures a budget's label quotes: `{director}` and `{tris}`. */
const LABEL_FACTS: Record<string, string> = {
  director: `${CHUNK_BUDGET_KB.director} kB`,
  tris: MODEL_BUDGET.tris.toLocaleString("en-GB"),
};

/** Replaces `{key}` tokens in a budget's label. Throws on an unknown key. */
export function fillBudget(text: string): string {
  return text.replace(/\{([^{}]*)\}/g, (_, key: string) => {
    if (!Object.hasOwn(LABEL_FACTS, key)) throw new Error(`[content] unknown budget fact "{${key}}"`);
    return LABEL_FACTS[key];
  });
}
