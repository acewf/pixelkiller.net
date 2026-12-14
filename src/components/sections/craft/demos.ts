import { createLoader, type LoadTask } from "@/motion/loader";
import { bezier, cssEase, dur, ease, intro, kill, stagger, type Bezier } from "@/motion/tokens";
import { cellTransform } from "./cube";

/**
 * The Craft figures' behaviour, loaded when the section nears the viewport (CraftEnhancer). It drives the
 * server markup in Figures.tsx: no copy lives here, the labels come from data attributes. Each figure runs
 * only while it is on screen. With reduced motion, or in the css tier, a press jumps to the end state.
 */

interface Fig {
  frame: HTMLElement;
  button: HTMLButtonElement | null;
  /** On screen now. */
  seen: boolean;
  still: boolean;
  /** The status line: true says the "done" line, false the "idle" one. */
  say(done: boolean): void;
  /** The button's text: its alternative while `on`. */
  label(on: boolean): void;
  /** Runs once, the first time 40% of the figure is on screen. */
  onFirstView?: () => void;
  /** A timer and a listener that the cleanup removes. */
  later(fn: () => void, ms: number): void;
  listen<K extends keyof HTMLElementEventMap>(target: HTMLElement | null, type: K, fn: (event: HTMLElementEventMap[K]) => void): void;
  cleanups: (() => void)[];
}

const on = (el: Element | null | undefined, value: boolean) => el?.toggleAttribute("data-on", value);
const random = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** Runs `frame(progress)` over `ms` on the eased curve, and only while the figure is on screen: off screen it ends at once. */
function tween(fig: Fig, ms: number, curve: Bezier, frame: (p: number) => void, done?: () => void): () => void {
  let id = 0;
  const start = performance.now();
  const tick = (now: number) => {
    const t = fig.still || !fig.seen ? 1 : Math.min(1, (now - start) / ms);
    frame(bezier(curve, t));
    if (t < 1) id = requestAnimationFrame(tick);
    else done?.();
  };
  if (fig.still) tick(start);
  else id = requestAnimationFrame(tick);
  const cancel = () => cancelAnimationFrame(id);
  fig.cleanups.push(cancel);
  return cancel;
}

function cube(fig: Fig) {
  const cells = [...fig.frame.querySelectorAll<SVGUseElement>("[data-cell]")].map((el) => ({
    el,
    cell: el.dataset.cell!.split(",").map(Number),
  }));
  let apart = 1;
  let open = true;
  let target = 1;
  let follow = 0;
  let stopTween = () => {};
  const draw = (value: number) => {
    apart = value;
    for (const { el, cell } of cells) el.setAttribute("transform", cellTransform(cell, value));
    if (apart > 0.5 !== open) {
      open = apart > 0.5;
      fig.label(open);
      fig.say(open);
    }
  };
  const to = (value: number, ms: number, curve: Bezier) => {
    stopTween();
    cancelAnimationFrame(follow);
    const from = apart;
    stopTween = tween(fig, ms, curve, (p) => draw(from + (value - from) * p));
  };
  // The pointer scrubs: across the frame from left (together) to right (apart), eased towards it each frame.
  const chase = () => {
    draw(apart + (target - apart) * 0.18);
    follow = Math.abs(target - apart) > 0.002 ? requestAnimationFrame(chase) : 0;
  };
  const move = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    const box = fig.frame.getBoundingClientRect();
    target = Math.min(1, Math.max(0, (event.clientX - box.left - box.width * 0.15) / (box.width * 0.7)));
    stopTween();
    // Direct manipulation, so it works without motion too: there the cube follows the pointer exactly.
    if (fig.still) draw(target);
    else if (!follow) follow = requestAnimationFrame(chase);
  };
  fig.listen(fig.frame, "pointermove", move);
  fig.cleanups.push(() => cancelAnimationFrame(follow));
  fig.listen(fig.button, "click", () => to(open ? 0 : 1, dur[5], ease.inout));
  if (!fig.still) {
    // Start together while out of sight; the first view pulls it apart.
    if (!fig.seen) draw(0);
    fig.onFirstView = () => {
      if (apart < 0.5) fig.later(() => to(1, dur[6], ease.out), dur[3]);
    };
  }
}

function introFig(fig: Fig) {
  const cells = [...fig.frame.querySelectorAll<HTMLElement>("[data-fill]")].sort((a, b) => Number(a.dataset.fill) - Number(b.dataset.fill));
  const jobs = [...fig.frame.querySelectorAll<HTMLElement>("[data-job]")];
  const track = fig.frame.querySelector<HTMLElement>(".pk-fig__track");
  const clock = fig.frame.querySelector<HTMLElement>("[data-clock]");
  const root = fig.frame.firstElementChild as HTMLElement | null;
  const total = cells.length;
  let id = 0;
  const render = (filled: number, seconds: number, done: Set<string>) => {
    cells.forEach((c, i) => on(c, i < filled));
    for (const j of jobs) on(j, done.has(j.dataset.job!));
    track?.style.setProperty("--t", String(Math.min(1, (seconds * 1000) / intro.cap)));
    if (clock) clock.textContent = `${String(filled).padStart(2, "0")} / ${total} · ${seconds.toFixed(2)} s`;
  };
  const run = () => {
    cancelAnimationFrame(id);
    // Sample timings for the three jobs; one replay in four has slow shaders, so the cap shows.
    const compile = Math.random() < 0.25 ? random(2.6, 3.4) : random(0.2, 1.3);
    const at: Record<LoadTask, number> = { fonts: random(0.08, 0.45), compile, frame: compile + random(0.05, 0.25) };
    const loader = createLoader(total);
    const done = new Set<string>();
    root?.removeAttribute("data-loaded");
    root?.removeAttribute("data-capped");
    fig.say(false);
    const finish = (seconds: number) => {
      root?.setAttribute("data-loaded", "");
      // The loader gave up waiting: a job was still running at the cap.
      root?.toggleAttribute("data-capped", done.size < jobs.length);
      fig.say(true);
      render(total, Math.min(seconds, intro.cap / 1000), done);
    };
    if (fig.still || !fig.seen) {
      for (const job of Object.keys(at) as LoadTask[]) if (at[job] * 1000 < intro.cap) done.add(job);
      return finish(Math.min(intro.cap / 1000, Math.max(intro.min / 1000, at.frame)));
    }
    const start = performance.now() / 1000;
    loader.begin(start);
    const tick = () => {
      const now = performance.now() / 1000;
      const t = now - start;
      for (const job of Object.keys(at) as LoadTask[]) {
        if (t >= at[job] && !done.has(job)) {
          done.add(job);
          loader.complete(job);
        }
      }
      const state = loader.step(now);
      if (state.loadedAt !== null) return finish(state.loadedAt - start);
      // Scrolled away mid-run: end it rather than animate off screen.
      if (!fig.seen) return finish(Math.max(intro.min / 1000, t));
      render(state.filled, t, done);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
  };
  fig.cleanups.push(() => cancelAnimationFrame(id));
  fig.listen(fig.button, "click", run);
  if (!fig.still) {
    if (!fig.seen) render(0, 0, new Set());
    fig.onFirstView = run;
  }
}

function killFig(fig: Fig) {
  const stage = fig.frame.querySelector<HTMLElement>("[data-stage]")!;
  const tile = stage.querySelector<HTMLElement>("[data-tile]")!;
  const next = stage.querySelector<HTMLElement>("[data-next]");
  const kills = stage.querySelector<HTMLElement>("[data-kills]");
  const COLS = 12;
  const ROWS = 7;
  let dead = false;
  let busy = false;
  let count = 0;
  let shards: HTMLElement | null = null;
  let running: Animation[] = [];

  const settle = (killed: boolean) => {
    busy = false;
    dead = killed;
    stage.toggleAttribute("data-dead", killed);
    shards?.remove();
    shards = null;
    running = [];
    if (next) next.textContent = count ? stage.dataset.later! : stage.dataset.first!;
    if (kills) kills.textContent = String(count).padStart(2, "0");
    fig.label(killed);
    fig.say(killed);
  };

  // The tile cut into voxels, each one carrying its piece of the tile (a clone, offset), like the real kill.
  const cut = () => {
    const w = tile.offsetWidth;
    const h = tile.offsetHeight;
    const layer = document.createElement("div");
    layer.className = "pk-fig__shards pointer-events-none absolute";
    Object.assign(layer.style, { left: `${tile.offsetLeft}px`, top: `${tile.offsetTop}px`, width: `${w}px`, height: `${h}px` });
    const pieces: { el: HTMLElement; x: number; y: number }[] = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const el = document.createElement("i");
        const x = (c * w) / COLS;
        const y = (r * h) / ROWS;
        Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w / COLS + 0.5}px`, height: `${h / ROWS + 0.5}px` });
        const face = tile.cloneNode(true) as HTMLElement;
        face.removeAttribute("data-tile");
        Object.assign(face.style, { left: `${-x}px`, top: `${-y}px`, width: `${w}px`, height: `${h}px` });
        el.append(face);
        layer.append(el);
        pieces.push({ el, x: x + w / COLS / 2, y: y + h / ROWS / 2 });
      }
    }
    stage.append(layer);
    return { layer, pieces, w, h };
  };

  const play = (killing: boolean, ox: number, oy: number) => {
    if (busy) return;
    if (fig.still) {
      if (killing) count++;
      return settle(killing);
    }
    busy = true;
    const total = killing ? (count ? kill.later : kill.first) : kill.later;
    if (killing) count++;
    const { layer, pieces, w, h } = cut();
    shards = layer;
    stage.setAttribute("data-shattering", "");
    const reach = Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy));
    running = pieces.map(({ el, x, y }) => {
      const d = Math.hypot(x - ox, y - oy) / reach;
      const angle = Math.atan2(y - oy, x - ox);
      const push = 40 + 90 * (1 - d) + random(0, 40);
      const gone = {
        transform: `translate(${Math.cos(angle) * push}px, ${Math.sin(angle) * push + random(10, 50)}px) rotate(${random(-90, 90)}deg) scale(0.35)`,
        opacity: 0,
      };
      const whole = { transform: "none", opacity: 1 };
      // Pieces nearest the point break first; on the way back the furthest arrive first.
      const lag = (killing ? d : 1 - d) * total * 0.35;
      return el.animate(killing ? [whole, gone] : [gone, whole], {
        duration: total * 0.65,
        delay: lag,
        easing: cssEase(killing ? "in" : "out"),
        fill: "both",
      });
    });
    stage.removeAttribute("data-dead");
    // A timer, not the last frame, gives control back (as in the real kill).
    fig.later(() => {
      stage.removeAttribute("data-shattering");
      settle(killing);
    }, total);
  };

  const press = (x?: number, y?: number) => play(!dead, x ?? tile.offsetWidth / 2, y ?? tile.offsetHeight / 2);
  fig.listen(fig.button, "click", () => press());
  const click = (event: PointerEvent) => {
    const box = tile.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    if (dead || (x >= 0 && y >= 0 && x <= box.width && y <= box.height)) press(x, y);
  };
  fig.listen(stage, "pointerdown", click);
  // On first view the tile breaks once, and the figure waits dead (its hollow cracked) for a press to restore it.
  if (!fig.still) fig.onFirstView = () => press();
  fig.cleanups.push(() => {
    for (const a of running) a.cancel();
  });
}

function bars(fig: Fig) {
  const fills = [...fig.frame.querySelectorAll<HTMLElement>("[data-bar]")];
  const counter = fig.frame.querySelector<HTMLElement>("[data-frame]");
  const frames = Number(fig.frame.querySelector<HTMLElement>("[data-frames]")?.dataset.frames ?? 0);
  const show = (p: number, jitter: number) => {
    for (const el of fills) {
      const v = Number(el.dataset.bar);
      el.style.setProperty("--v", String(Math.min(1, v * (1 + jitter * random(-0.18, 0.18)))));
    }
    if (counter) counter.textContent = String(Math.round(p * frames)).padStart(3, "0");
  };
  const run = () => {
    fig.say(false);
    // Linear: the frames tick at a steady rate; the bars wobble frame to frame and settle on the measured means.
    tween(fig, dur[6], [0, 0, 1, 1], (p) => show(p, p < 1 ? 1 : 0), () => fig.say(true));
  };
  fig.listen(fig.button, "click", run);
  if (!fig.still) {
    if (!fig.seen) show(0, 0);
    fig.onFirstView = run;
  }
}

function gates(fig: Fig) {
  const steps = [...fig.frame.querySelectorAll<HTMLElement>("[data-step]")];
  const checks = [...fig.frame.querySelectorAll<HTMLElement>("[data-check]")];
  const stamp = fig.frame.querySelector<HTMLElement>("[data-stamp]");
  let timers: number[] = [];
  const clear = () => {
    for (const t of timers) clearTimeout(t);
    timers = [];
  };
  const at = (ms: number, fn: () => void) => {
    if (fig.still || !fig.seen) fn();
    else timers.push(window.setTimeout(fn, ms));
  };
  const run = () => {
    clear();
    fig.say(false);
    for (const el of [...steps, ...checks, stamp]) on(el, false);
    // Spec, then build with its four checks ticking, then review, then done: one beat (dur-4) per step.
    at(dur[2], () => on(steps[0], true));
    at(dur[2] + dur[4], () => on(steps[1], true));
    checks.forEach((el, i) => at(dur[2] + dur[4] + dur[2] + i * stagger * 3, () => on(el, true)));
    at(dur[2] + dur[4] * 2 + dur[2], () => on(steps[2], true));
    at(dur[2] + dur[4] * 3, () => {
      on(stamp, true);
      fig.say(true);
    });
  };
  fig.cleanups.push(clear);
  fig.listen(fig.button, "click", run);
  if (!fig.still) {
    if (!fig.seen) for (const el of [...steps, ...checks, stamp]) on(el, false);
    fig.onFirstView = run;
  }
}

const SETUP: Record<string, (fig: Fig) => void> = { cube, intro: introFig, kill: killFig, "real-pixels": bars, gates };

/** Wires every Craft figure in `section`. Returns the cleanup. */
export function mountCraft(section: HTMLElement): () => void {
  const root = document.documentElement;
  const still =
    matchMedia("(prefers-reduced-motion: reduce)").matches || (root.dataset.runTier ?? root.dataset.tier) === "css";
  const figs: Fig[] = [];
  const views = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const fig = figs.find((f) => f.frame === entry.target);
        if (!fig) continue;
        fig.seen = entry.isIntersecting;
        if (entry.intersectionRatio >= 0.4 && fig.onFirstView) {
          const first = fig.onFirstView;
          fig.onFirstView = undefined;
          first();
        }
      }
    },
    { threshold: [0, 0.4] },
  );

  for (const frame of section.querySelectorAll<HTMLElement>("[data-fig]")) {
    const id = frame.dataset.fig!;
    const figure = frame.closest("figure");
    const status = figure?.querySelector<HTMLElement>("[data-status]");
    const live = figure?.querySelector<HTMLElement>("[data-status-live]");
    const button = section.querySelector<HTMLButtonElement>(`[aria-controls="${figure?.id}"]`);
    const text = button?.querySelector<HTMLElement>("[data-try-label]");
    const box = frame.getBoundingClientRect();
    const fig: Fig = {
      frame,
      button,
      seen: box.bottom > 0 && box.top < innerHeight,
      still,
      say: (done) => {
        const line = done ? status?.dataset.done : status?.dataset.idle;
        if (status && line && status.textContent !== line) {
          status.textContent = line;
          if (live) live.textContent = line;
        }
      },
      label: (alt) => {
        if (text && button) text.textContent = (alt && button.dataset.alt) || button.dataset.label || "";
      },
      later: (fn, ms) => {
        const t = window.setTimeout(fn, ms);
        fig.cleanups.push(() => clearTimeout(t));
      },
      listen: (target, type, fn) => {
        target?.addEventListener(type, fn);
        fig.cleanups.push(() => target?.removeEventListener(type, fn));
      },
      cleanups: [],
    };
    SETUP[id]?.(fig);
    if (button) button.disabled = false;
    figs.push(fig);
    views.observe(frame);
  }

  return () => {
    views.disconnect();
    for (const fig of figs) for (const fn of fig.cleanups) fn();
  };
}
