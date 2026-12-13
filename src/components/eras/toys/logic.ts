/**
 * The toys' rules, as pure functions: what each press does to the DOM half of a toy (its status line,
 * the Mobbit ticket pile, the Pkage preloader, the Novabase counter). The era stage reads the same
 * results later through the `pk:era-toy` event.
 */
import type { ChapterId } from "@/content/career";

/** Fills `{name}` slots in a copy string. */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`));

/** `4212` → `4 212`: thin groups, as the address chip prints them. */
export const group = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, " ");

/* ---- Ledger: each confirmation links the next block. */
export const LEDGER_BLOCK = 4212;

/* ---- Gamesys: each win pays 30 credits. */
export const CREDITS_START = 27;
export const CREDITS_WIN = 30;

/* ---- Mobbit: the board serves A 027; the first ticket is A 032, so four are ahead of it. */
export const SERVING = 27;
export const FIRST_TICKET = 32;
/** The pile beside the button keeps the five newest tickets. */
export const PILE = 5;

export interface Ticket {
  /** The ticket's number, 32 for A 032. */
  n: number;
  /** The visitor's local time when it printed, `14:05`. */
  time: string;
}

export const ticketNumber = (n: number): string => String(n).padStart(3, "0");

/** Prints the next ticket onto the pile: numbers run on from the last one printed; the oldest drops off past five. */
export function takeTicket(pile: readonly Ticket[], taken: number, time: string): { pile: Ticket[]; ticket: Ticket; ahead: number } {
  const ticket = { n: FIRST_TICKET + taken, time };
  return { pile: [...pile, ticket].slice(-PILE), ticket, ahead: ticket.n - SERVING - 1 };
}

/* ---- Pkage: the player runs one loop of this many seconds, then starts it again. */
export const LOOP_SECONDS = 48;
/** The loop's clock ticks once a second: a clock, not a motion duration. */
export const CLOCK_TICK_MS = 1000;

/** `75` → `1:15`. */
export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/* ---- Novabase: a course of twelve modules; three are done when the page loads. */
export const MODULES = 12;
export const MODULES_DONE = 3;

/** The module counter after a press: one more, or back to none once the course is complete. */
export const nextLesson = (done: number): number => (done >= MODULES ? 0 : done + 1);

/** The event the era stage listens to: which era's toy, and what it did. */
export const TOY_EVENT = "pk:era-toy";
export interface ToyDetail {
  era: ChapterId;
  action: string;
}

export function announceToy(detail: ToyDetail): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<ToyDetail>(TOY_EVENT, { detail }));
}
