import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { kill } from "@/motion/tokens";
import { COST_LIMIT_MS, INTERVAL_LIMIT_MS } from "@/webgl/core/ladder";
import { BUDGETS, CHUNK_BUDGET_KB, fillBudget, MODEL_BUDGET, MODEL_GZIP_MAX } from "./budgets";
import { site } from "./site";

const root = join(__dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("the budgets Practices prints", () => {
  it("reads the kill and the frame budgets from the code that enforces them", () => {
    expect(BUDGETS["kill-first"].value).toBe(String(kill.first / 1000));
    expect(BUDGETS["kill-later"].value).toBe(String(kill.later / 1000));
    expect(BUDGETS.draw.value).toBe(String(COST_LIMIT_MS));
    expect(BUDGETS.interval.value).toBe(String(INTERVAL_LIMIT_MS));
  });

  it("matches the model budget in scripts/models/build.mjs", () => {
    const m = /const BUDGET = \{ tris: (\d+), gzip: (\d+) \* 1024 \}/.exec(read("scripts/models/build.mjs"));
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(MODEL_BUDGET.tris);
    expect(Number(m![2])).toBe(MODEL_BUDGET.gzipKb);
  });

  it("measures the heaviest era model from the manifest the build writes, inside its budget", () => {
    const manifest = JSON.parse(read("public/models/eras/manifest.json"));
    const hi = Object.values(manifest.models as Record<string, { files: { hi: { gzip: number } } }>).map((m) => m.files.hi.gzip);
    expect(MODEL_GZIP_MAX).toBe(Math.max(...hi));
    expect(BUDGETS["era-model"].actual).toEqual({ value: (MODEL_GZIP_MAX / 1024).toFixed(1), share: MODEL_GZIP_MAX / (80 * 1024) });
    expect(BUDGETS["era-model"].actual!.share).toBeLessThanOrEqual(1);
    // Only the model has a recorded measurement; every other row prints its budget alone.
    expect(Object.entries(BUDGETS).filter(([, b]) => b.actual).map(([id]) => id)).toEqual(["era-model"]);
  });

  it("matches the zero layout shift and the zero fallback code the end-to-end tests hold", () => {
    const tiers = read("e2e/tiers.spec.ts");
    expect(tiers).toContain("__cls)).toBe(0)");
    expect(tiers).toContain("0 KB of fallback code");
    expect([BUDGETS.shift.value, BUDGETS.fallback.value]).toEqual(["0", "0"]);
  });

  it("quotes the chunk budgets of spec #28", () => {
    expect(CHUNK_BUDGET_KB).toEqual({ director: 6, era: 5 });
    expect(BUDGETS["era-chunk"].value).toBe("5");
  });

  it("has a label for every budget, and every label fills", () => {
    const ids = site.practices.budgets.rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(Object.keys(BUDGETS).sort());
    for (const row of site.practices.budgets.rows) expect(fillBudget(row.label)).not.toMatch(/[{}]/);
    expect(() => fillBudget("{nope}")).toThrow();
  });
});
