import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const GLOBALS = join(__dirname, "../app/globals.css");

/**
 * The whole stylesheet as one text, the way the build sees it: src/app/globals.css with each local `@import "./…css"`
 * replaced by that file, in order. Tests that check CSS against TypeScript read this, so they do not care which area
 * file a rule lives in.
 */
export function readStyles(file = GLOBALS): string {
  return readFileSync(file, "utf8").replace(/@import\s+"(\.{1,2}\/[^"]+\.css)";/g, (_, rel: string) => readStyles(join(dirname(file), rel)));
}
