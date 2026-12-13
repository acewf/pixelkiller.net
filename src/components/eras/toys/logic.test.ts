import { describe, expect, it } from "vitest";
import { site } from "@/content/site";
import { fill, FIRST_TICKET, group, MODULES, MODULES_DONE, nextLesson, PILE, SERVING, takeTicket, ticketNumber, type Ticket } from "./logic";

describe("Mobbit tickets", () => {
  it("numbers run on from A 032, four ahead of the first", () => {
    let pile: Ticket[] = [];
    const seen: string[] = [];
    for (let taken = 0; taken < 3; taken++) {
      const next = takeTicket(pile, taken, "14:05");
      pile = next.pile;
      seen.push(`${ticketNumber(next.ticket.n)}:${next.ahead}`);
    }
    expect(FIRST_TICKET - SERVING - 1).toBe(4);
    expect(seen).toEqual(["032:4", "033:5", "034:6"]);
  });

  it("keeps the five newest on the pile", () => {
    let pile: Ticket[] = [];
    for (let taken = 0; taken < 8; taken++) pile = takeTicket(pile, taken, `t${taken}`).pile;
    expect(pile).toHaveLength(PILE);
    expect(pile.map((t) => t.n)).toEqual([35, 36, 37, 38, 39]);
    expect(pile.at(-1)!.time).toBe("t7");
  });

  it("prints the status the spec gives", () => {
    const c = site.work.eras.toys.mobbit;
    const { ticket, ahead } = takeTicket([], 0, "14:05");
    expect(fill(c.taken, { ticket: fill(c.ticket, { n: ticketNumber(ticket.n) }), ahead })).toBe("Your number is A 032. 4 ahead of you.");
  });
});

describe("Novabase module counter", () => {
  it("counts up to twelve, then starts again", () => {
    const run = [MODULES_DONE];
    while (run.length < 12) run.push(nextLesson(run.at(-1)!));
    expect(run).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0, 1]);
    expect(nextLesson(MODULES)).toBe(0);
  });

  it("reads `Module 4 of 12 complete` after the first press", () => {
    expect(fill(site.work.eras.toys.novabase.progress, { n: nextLesson(MODULES_DONE), total: MODULES })).toBe("Module 4 of 12 complete");
  });
});

describe("copy helpers", () => {
  it("fills slots and leaves unknown ones", () => {
    expect(fill("{a} and {b}", { a: 1 })).toBe("1 and {b}");
  });
  it("groups thousands with a space", () => {
    expect(group(4212)).toBe("4 212");
    expect(group(42)).toBe("42");
  });
});
