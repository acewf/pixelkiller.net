/**
 * Wires the site's events to the synth, once sound is on. Imported dynamically by the toggle, so a visitor
 * who never turns sound on never downloads it (or synth.ts, which it imports in turn).
 *
 * The AudioContext is created lazily on the first user gesture after start (autoplay policy), suspended
 * while the tab is hidden, and torn down with `stop()`. Events that arrive before the context exists are
 * dropped. Reduced motion does not matter here: sound is its own opt-in (only the Pkage cubes' turn ticks follow it,
 * since under reduced motion the cubes do not turn).
 *
 * The Pkage player: while its toy plays and its era is on screen, the synth plays the groove (`GROOVE`), scheduled a
 * little ahead on the audio clock from the press, so it keeps time; after a press each cube ticks as it turns.
 */
import { chromeState, type ChromeSnapshot } from "../components/chrome/chromeState";
import { CELL_COUNT } from "../content/career";
import { TOY_EVENT, type ToyDetail } from "../components/eras/toys/logic";
import { KILL_EVENT } from "../motion/kill";
import { beat } from "../motion/tokens";
import { createSynth, GROOVE, type ContextLike, type Synth } from "./synth";

/** At most one hover blip in this many milliseconds. */
export const HOVER_GAP = 90;
/** The groove is scheduled this often (ms), this far ahead (s): a sixteenth, and two. */
const PUMP_MS = beat / 4;
const AHEAD = 2 * GROOVE.step;

type Ctx = ContextLike & { state: string; resume(): Promise<void>; suspend(): Promise<void>; close(): Promise<void> };

export interface SoundOptions {
  /** Creates the context. Defaults to `new AudioContext()`. */
  create?: () => Ctx | null;
  now?: () => number;
  /** The css tier gets fewer events: no hover. */
  hover?: () => boolean;
  /** Sound was just turned on by a press (as opposed to restored from storage): that press is the gesture. */
  pressed?: boolean;
}

const defaultCreate = (): Ctx | null => {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor ? (new Ctor() as unknown as Ctx) : null;
};

const noHover = () => {
  const root = document.documentElement;
  return root.dataset.tier === "css" || root.dataset.gl === "off";
};

export function startSound(options: SoundOptions = {}): () => void {
  const create = options.create ?? defaultCreate;
  const now = options.now ?? (() => performance.now());
  const canHover = options.hover ?? (() => !noHover());
  let ctx: Ctx | null = null;
  let synth: Synth | null = null;
  let last: ChromeSnapshot = chromeState.get();
  let lastHover = -Infinity;
  let stopped = false;
  /** The groove: its first step on the audio clock (-1: at the next pump), the next step, whether the turns tick. */
  let groove: { start: number; step: number; turns: boolean; toy: HTMLElement } | null = null;
  let pump = 0;
  let near = false;
  let seen: IntersectionObserver | null = null;

  const ensure = () => {
    if (stopped) return;
    if (!ctx) {
      try {
        ctx = create();
      } catch {
        ctx = null;
      }
      if (ctx) synth = createSynth(ctx);
    }
    if (ctx && ctx.state === "suspended" && !document.hidden) void ctx.resume().catch(() => {});
  };
  const live = () => (ctx && synth && ctx.state !== "closed" && !document.hidden ? synth : null);

  const onState = (s: ChromeSnapshot) => {
    const before = last;
    last = s;
    const out = live();
    if (!out) return;
    if (s.loading !== null && s.loading !== before.loading && s.loading > (before.loading ?? 0)) {
      out.tick(s.loading / CELL_COUNT);
    } else if (s.loading === null && before.loading !== null) {
      out.assemble();
    }
    if (s.cell && s.cell.title !== null && s.loading === null && s.cell.index !== before.cell?.index && canHover()) {
      const t = now();
      if (t - lastHover >= HOVER_GAP) {
        lastHover = t;
        out.hover();
      }
    }
  };
  const onKill = () => live()?.kill();

  const toy = () => document.getElementById("toy-pkage");
  const stopGroove = () => {
    groove = null;
    window.clearInterval(pump);
    pump = 0;
    seen?.disconnect();
    seen = null;
  };
  const step = () => {
    // A navigation away unmounts the toy with no Pause.
    if (!groove || !groove.toy.isConnected) return stopGroove();
    const out = live();
    if (!out || !ctx) return;
    const clock = ctx.currentTime;
    if (groove.start < 0) groove.start = clock;
    // Fallen behind (a late context, a throttled timer): skip to now rather than play a pile of steps at once.
    const late = Math.floor((clock - groove.start) / GROOVE.step);
    if (late > groove.step) groove.step = late;
    for (let at = groove.start + groove.step * GROOVE.step; at < clock + AHEAD; at += GROOVE.step) {
      if (near) {
        out.groove(groove.step, at);
        if (groove.turns && groove.step < GROOVE.turns) out.turn(groove.step, at);
      }
      groove.step++;
    }
  };
  const startGroove = (pressed: boolean) => {
    stopGroove();
    const button = toy();
    if (!button) return;
    const era = document.getElementById("era-pkage");
    const r = era?.getBoundingClientRect();
    near = !!r && r.bottom > 0 && r.top < window.innerHeight;
    if (era && typeof IntersectionObserver === "function") {
      seen = new IntersectionObserver((entries) => entries.forEach((e) => (near = e.isIntersecting)));
      seen.observe(era);
    }
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    groove = { start: ctx && live() ? ctx.currentTime : -1, step: 0, turns: pressed && !still, toy: button };
    pump = window.setInterval(step, PUMP_MS);
    step();
  };
  const onToy = (event: Event) => {
    const { era, action } = (event as CustomEvent<ToyDetail>).detail;
    if (era !== "pkage") return;
    if (action === "play") startGroove(true);
    else stopGroove();
  };
  const onVisibility = () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  };

  const gestures = ["pointerdown", "keydown", "touchend"] as const;
  for (const name of gestures) window.addEventListener(name, ensure, { capture: true, passive: true });
  window.addEventListener(KILL_EVENT, onKill);
  window.addEventListener(TOY_EVENT, onToy);
  document.addEventListener("visibilitychange", onVisibility);
  const off = chromeState.subscribe(onState);
  // The press that turned sound on is itself the gesture, and it came before this module had loaded.
  if (options.pressed) ensure();
  // Sound turned on while the player plays: the groove joins it (with no turn ticks: the cubes have turned).
  if (toy()?.dataset.state === "playing") startGroove(false);

  return () => {
    stopped = true;
    stopGroove();
    off();
    for (const name of gestures) window.removeEventListener(name, ensure, { capture: true });
    window.removeEventListener(KILL_EVENT, onKill);
    window.removeEventListener(TOY_EVENT, onToy);
    document.removeEventListener("visibilitychange", onVisibility);
    const done = ctx;
    ctx = null;
    synth = null;
    if (done && done.state !== "closed") void done.close().catch(() => {});
  };
}
