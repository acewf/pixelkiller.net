/**
 * Wires the site's events to the synth, once sound is on. Imported dynamically by the toggle, so a visitor
 * who never turns sound on never downloads it (or synth.ts, which it imports in turn).
 *
 * The AudioContext is created lazily on the first user gesture after start (autoplay policy), suspended
 * while the tab is hidden, and torn down with `stop()`. Events that arrive before the context exists are
 * dropped. Reduced motion does not matter here: sound is its own opt-in.
 */
import { chromeState, type ChromeSnapshot } from "../components/chrome/chromeState";
import { CELL_COUNT } from "../content/career";
import { KILL_EVENT } from "../motion/kill";
import { createSynth, type ContextLike, type Synth } from "./synth";

/** At most one hover blip in this many milliseconds. */
export const HOVER_GAP = 90;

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
  const onVisibility = () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  };

  const gestures = ["pointerdown", "keydown", "touchend"] as const;
  for (const name of gestures) window.addEventListener(name, ensure, { capture: true, passive: true });
  window.addEventListener(KILL_EVENT, onKill);
  document.addEventListener("visibilitychange", onVisibility);
  const off = chromeState.subscribe(onState);
  // The press that turned sound on is itself the gesture, and it came before this module had loaded.
  if (options.pressed) ensure();

  return () => {
    stopped = true;
    off();
    for (const name of gestures) window.removeEventListener(name, ensure, { capture: true });
    window.removeEventListener(KILL_EVENT, onKill);
    document.removeEventListener("visibilitychange", onVisibility);
    const done = ctx;
    ctx = null;
    synth = null;
    if (done && done.state !== "closed") void done.close().catch(() => {});
  };
}
