import type { When } from "./career";

const one = (w: When, months: string[]) => (w.month ? `${months[w.month - 1]} ${w.year}` : String(w.year));

/** "Jul 2025 – May 2026", or "May 2026 – Now" when `end` is null. */
export function formatRange(start: When, end: When | null, months: string[], present: string): string {
  return `${one(start, months)} – ${end ? one(end, months) : present}`;
}
