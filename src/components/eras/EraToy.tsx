"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ChapterId } from "@/content/career";
import { site } from "@/content/site";
import { dur } from "@/motion/tokens";
import {
  announceToy,
  CREDITS_START,
  CREDITS_WIN,
  fill,
  group,
  LEDGER_BLOCK,
  MODULES,
  MODULES_DONE,
  nextLesson,
  SERVING,
  takeTicket,
  ticketNumber,
  type Ticket,
} from "./toys/logic";

const copy = site.work.eras.toys;
const noSubscription = () => () => {};
/** False on the server and in the first client render, true once hydrated: the button is disabled until it works. */
const useHydrated = () =>
  useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A one-shot wall-clock timer, cleared on unmount and when it is set again. */
function useTimer() {
  const id = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(id.current), []);
  return (fn: () => void, ms: number) => {
    clearTimeout(id.current);
    id.current = setTimeout(fn, ms);
  };
}

interface ShellProps {
  era: ChapterId;
  label: string;
  status: string;
  onPress: () => void;
  state?: string;
  children?: ReactNode;
}

/**
 * The toy row: one real button and the status line that announces what it did. Below 900 px the status takes its own
 * line under the button: beside it, a short status sat on the button's line and a longer one wrapped beneath, so a
 * press moved everything under the row.
 */
function Shell({ era, label, status, onPress, state, children }: ShellProps) {
  const ready = useHydrated();
  const name = site.career.chapters.find((c) => c.id === era)?.name;
  return (
    <div className="pk-toy-row mt-7 flex flex-wrap items-center gap-x-5 gap-y-3.5">
      <button
        type="button"
        // Disabled only until the page is hydrated: it looks the same, it just does not take the press yet.
        className="pk-toy relative isolate inline-flex min-h-12 cursor-pointer items-center gap-3 overflow-hidden bg-[color-mix(in_srgb,var(--pk-ground)_70%,transparent)] px-[22px] tracking-[0.1em] text-ink uppercase disabled:cursor-default motion-safe:not-disabled:active:scale-[0.98]"
        id={`toy-${era}`}
        disabled={!ready}
        data-state={state}
        aria-describedby={`toy-${era}-status`}
        onClick={onPress}
      >
        <i aria-hidden="true" />
        <span>{label}</span>
      </button>
      <p className="pk-toy__status label-mono min-h-[1.5em] text-muted max-wide:basis-full" role="status" aria-live="polite" aria-atomic="true" id={`toy-${era}-status`}>
        <span className="sr-only">{name}: </span>
        {status}
      </p>
      {children}
    </div>
  );
}

function Undrd() {
  const c = copy.undrd;
  const [held, setHeld] = useState(false);
  const press = () => {
    setHeld(!held);
    announceToy({ era: "undrd", action: held ? "start" : "hold" });
  };
  return <Shell era="undrd" label={held ? c.alt : c.label} status={held ? c.held : c.idle} onPress={press} />;
}

function Ledger() {
  const c = copy.ledger;
  const [phase, setPhase] = useState<"idle" | "confirming" | "confirmed">("idle");
  const [blocks, setBlocks] = useState(0);
  const later = useTimer();
  const confirm = () => {
    setPhase("confirmed");
    setBlocks((b) => b + 1);
    announceToy({ era: "ledger", action: "confirmed" });
  };
  const press = () => {
    if (phase === "confirming") return;
    announceToy({ era: "ledger", action: "confirm" });
    if (reducedMotion()) return confirm();
    setPhase("confirming");
    later(confirm, dur[5]);
  };
  const status = phase === "idle" ? c.idle : phase === "confirming" ? c.confirming : fill(c.confirmed, { block: group(LEDGER_BLOCK + blocks) });
  return <Shell era="ledger" label={phase === "confirming" ? c.busy : c.label} status={status} state={phase} onPress={press} />;
}

function SquareEnix() {
  const c = copy["square-enix"];
  const [raised, setRaised] = useState(false);
  const [pressed, setPressed] = useState(false);
  const press = () => {
    setRaised(!raised);
    setPressed(true);
    announceToy({ era: "square-enix", action: raised ? "reset" : "raise" });
  };
  const status = raised ? c.raised : pressed ? c.reset : c.idle;
  return <Shell era="square-enix" label={raised ? c.alt : c.label} status={status} state={raised ? "raised" : undefined} onPress={press} />;
}

function Gamesys() {
  const c = copy.gamesys;
  const [spinning, setSpinning] = useState(false);
  const [credits, setCredits] = useState(CREDITS_START);
  const [won, setWon] = useState(false);
  const later = useTimer();
  const win = () => {
    setSpinning(false);
    setWon(true);
    setCredits((n) => n + CREDITS_WIN);
    announceToy({ era: "gamesys", action: "win" });
  };
  const press = () => {
    if (spinning) return;
    announceToy({ era: "gamesys", action: "spin" });
    if (reducedMotion()) return win();
    setSpinning(true);
    later(win, dur[6]);
  };
  const status = spinning ? c.spinning : won ? fill(c.won, { credits }) : fill(c.idle, { credits });
  return <Shell era="gamesys" label={c.label} status={status} state={spinning ? "spinning" : undefined} onPress={press} />;
}

function NutriVentures() {
  const c = copy["nutri-ventures"];
  const [jumps, setJumps] = useState(0);
  const press = () => {
    setJumps(jumps + 1);
    announceToy({ era: "nutri-ventures", action: "jump" });
  };
  return <Shell era="nutri-ventures" label={c.label} status={jumps ? fill(c.jumped, { n: jumps }) : c.idle} onPress={press} />;
}

function Mobbit() {
  const c = copy.mobbit;
  const [pile, setPile] = useState<Ticket[]>([]);
  const [taken, setTaken] = useState(0);
  const [status, setStatus] = useState(fill(c.idle, { ticket: fill(c.ticket, { n: ticketNumber(SERVING) }) }));
  const press = () => {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const next = takeTicket(pile, taken, time);
    setPile(next.pile);
    setTaken(taken + 1);
    setStatus(fill(c.taken, { ticket: fill(c.ticket, { n: ticketNumber(next.ticket.n) }), ahead: next.ahead }));
    announceToy({ era: "mobbit", action: "ticket" });
  };
  return (
    <Shell era="mobbit" label={c.label} status={status} onPress={press}>
      {/* The pile has its own line, a ticket tall before the first is taken (an unseen ticket beside the empty list
          holds it), so taking a ticket moves nothing under the row. */}
      <div className="flex basis-full items-end" aria-hidden="true">
        <ol className="flex items-end">
          {pile.map((t) => (
            <li key={t.n} className="pk-ticket -ml-1.5 grid gap-1 bg-[#f4f1e8] px-2.5 pt-2 pb-2.5 tracking-[0.06em] text-[#1d2426] first:ml-0">
              <b>{fill(c.ticket, { n: ticketNumber(t.n) })}</b>
              <span>{t.time}</span>
            </li>
          ))}
        </ol>
        {!pile.length && (
          <span className="pk-ticket invisible grid gap-1 px-2.5 pt-2 pb-2.5 tracking-[0.06em]">
            <b>{fill(c.ticket, { n: ticketNumber(SERVING) })}</b>
            <span>00:00</span>
          </span>
        )}
      </div>
    </Shell>
  );
}

function LeoBurnett() {
  const c = copy["leo-burnett"];
  const [car, setCar] = useState(false);
  const [pressed, setPressed] = useState(false);
  const press = () => {
    setCar(!car);
    setPressed(true);
    announceToy({ era: "leo-burnett", action: car ? "trainer" : "car" });
  };
  return <Shell era="leo-burnett" label={c.label} status={car ? c.car : pressed ? c.trainer : c.idle} state={car ? "car" : "trainer"} onPress={press} />;
}

function Novabase() {
  const c = copy.novabase;
  const [done, setDone] = useState(MODULES_DONE);
  const [restarted, setRestarted] = useState(false);
  const press = () => {
    const next = nextLesson(done);
    setDone(next);
    setRestarted(next === 0);
    announceToy({ era: "novabase", action: next === 0 ? "restart" : "lesson" });
  };
  const values = { n: done, total: MODULES };
  const status = done === MODULES ? fill(c.complete, values) : restarted ? fill(c.restarted, values) : fill(c.progress, values);
  return (
    <Shell era="novabase" label={done === MODULES ? c.alt : c.label} status={status} state={done === MODULES ? "complete" : undefined} onPress={press}>
      {/* The course and its certificate have their own line, the certificate's room kept (unseen) until the course is
          complete, so completing it moves nothing under the row; it mounts again as it shows, for its stamp. */}
      <span className="flex basis-full items-center gap-x-5" aria-hidden="true">
        <span className="pk-course inline-flex gap-[3px]">
          {Array.from({ length: MODULES }, (_, i) => (
            <i key={i} data-on={i < done ? "" : undefined} />
          ))}
        </span>
        <span
          key={done === MODULES ? "on" : "off"}
          className="pk-cert label-mono rotate-[-6deg] border-2 border-accent px-2.5 py-1.5 text-accent data-[none]:invisible"
          data-none={done === MODULES ? undefined : ""}
        >
          {c.certificate}
        </span>
      </span>
    </Shell>
  );
}

/**
 * The eras with a toy: one per era in the toys' copy (`site.work.eras.toys`), and only those; Pkage has none. EraHeader
 * decides from that copy whether an era has a toy (a server component cannot read this client map): the type keeps the
 * two lists the same.
 */
const TOYS: Record<keyof typeof copy, () => ReactNode> = {
  undrd: Undrd,
  ledger: Ledger,
  "square-enix": SquareEnix,
  gamesys: Gamesys,
  "nutri-ventures": NutriVentures,
  mobbit: Mobbit,
  "leo-burnett": LeoBurnett,
  novabase: Novabase,
};

/**
 * One era's toy: a real button, disabled in the server's markup and enabled on hydration (same box, so
 * nothing moves), and a `role="status"` line that says what it did. Its DOM result works in every tier
 * with no stage; each press also fires `pk:era-toy` for the era stage. Timers run on the wall clock, and
 * under reduced motion the result shows at once. An era with no toy renders nothing.
 */
export function EraToy({ era }: { era: ChapterId }) {
  const Toy = era in TOYS ? TOYS[era as keyof typeof TOYS] : null;
  return Toy ? <Toy /> : null;
}
