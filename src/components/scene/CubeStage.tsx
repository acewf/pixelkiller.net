"use client";

import { useEffect, useRef } from "react";
import { DETECTED_EVENT } from "@/components/tier/enhance";
import { KILL_EVENT, type KillDetail } from "@/motion/kill";
import { dur } from "@/motion/tokens";
import { chromeState } from "@/components/chrome/chromeState";
import { CELL_COUNT } from "@/content/career";
import { transition } from "@/components/nav/transition";
import type { CellEvent, IntroOptions, NdcRect, SceneRenderer } from "@/webgl/core/types";
import { startCssHero } from "./cssHero";
import { onSkip, rememberIntro } from "./introSession";

/** A box on screen, as a canvas's is measured (CSS px). */
type CanvasBox = Pick<DOMRect, "left" | "top" | "width" | "height">;
import type { SceneController } from "./mountScene";

/** Links, buttons and fields keep their clicks: the cube is never picked through them. */
const INTERACTIVE = "a, button, input, select, textarea, summary, label, [role='button']";
/** Pointer travel (CSS px) before a press on a cell becomes an orbit drag. */
const DRAG_THRESHOLD = 4;

/**
 * The fixed full-viewport stage the cube scene draws on. The canvas has
 * `pointer-events: none`, so it can never swallow a click: this component
 * listens on the window instead, feeds the scene the pointer, the scroll
 * position and the headline's safe zone, and decides whether a press belongs to
 * a cell (never when the pointer is over a link or a button).
 *
 * The css tier gets no canvas and loads no WebGL code.
 *
 * It also sets the intro's count, `09 / 27`, large over the cube while the cells land (#28): the scene says where the
 * cube is; the css tier's hero leaves it where its plan is (globals.css). And at Contact it shows the cube again, as the
 * visit's scoreboard, in Contact's `[data-finale-cube]` box.
 */
export function CubeStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const countRef = useRef<HTMLParagraphElement>(null);
  const filledRef = useRef<HTMLSpanElement>(null);

  // The intro's count follows the loader's fill, in every tier; the css hero's cube follows the kills.
  useEffect(() => {
    const count = filledRef.current;
    if (!count) return;
    let shown: number | null = null;
    let dead: ReadonlySet<number> | null = null;
    const paint = ({ loading, killed }: { loading: number | null; killed: ReadonlySet<number> }) => {
      // The css hero's cube shows the session's dead cells hollow, as the scene does.
      if (killed !== dead) {
        dead = killed;
        for (const el of document.querySelectorAll<SVGElement>(".css-hero [data-cell]")) el.toggleAttribute("data-killed", killed.has(Number(el.dataset.cell)));
      }
      if (loading === shown) return;
      shown = loading;
      // The count ends on the total (the fade out is css, as the intro plays), whatever the last frame sampled.
      count.textContent = String(loading ?? CELL_COUNT).padStart(2, "0");
    };
    paint(chromeState.get());
    const stop = chromeState.subscribe(paint);
    return () => {
      stop();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (document.documentElement.dataset.tier === "css") {
      canvas.dataset.stage = "off";
      return startCssHero();
    }

    const params = new URLSearchParams(location.search);
    const pinned = params.get("quality");
    const quality = pinned === "0" || pinned === "1" || pinned === "2" ? (Number(pinned) as 0 | 1 | 2) : undefined;

    const start = (
      mountScene: typeof import("./mountScene").mountScene,
      select: Parameters<typeof import("./mountScene").mountScene>[1],
      attributes: WebGLContextAttributes,
    ) => {
      const root = document.documentElement;
      const safeElements = [...document.querySelectorAll<HTMLElement>("[data-hero-safe]")];
      const hero = document.getElementById("top");
      /** Under 10% of the hero on screen: the scene is done for now (the loop parks at progress 1). */
      let heroGone = false;
      /** Contact's box for the cube, and whether any of it is on screen: the scene draws the finale there. */
      const finaleBox = document.querySelector<HTMLElement>("[data-finale-cube]");
      let finaleOn = false;
      let live: SceneRenderer | null = null;
      let box = canvas.getBoundingClientRect();
      let pointer: { x: number; y: number; type: string } | null = null;
      /** The cell the scene reports under the pointer (or the plan view): drives cursor, drag and press. */
      let hot: number | null = null;
      let press: { x: number; y: number; dragging: boolean } | null = null;
      const lit = new Set<Element>();
      // The scene draws dead cells as wire: follow the session's set (a kill, or the restore on load).
      let shownKilled = chromeState.get().killed;
      const stopKilled = chromeState.subscribe((snapshot) => {
        if (snapshot.killed === shownKilled) return;
        shownKilled = snapshot.killed;
        live?.setKilled?.([...shownKilled]);
      });
      let stopCssHero: (() => void) | null = null;

      // The intro: plays when the head script asked for it ("load"); a key or a click skips it.
      // Before the scene exists a skip only marks the intro as over, and the scene starts at its final frame.
      const startedAt = performance.now();
      let introOver = root.dataset.intro !== "load";
      const stopSkip = introOver
        ? () => {}
        : onSkip(() => {
            if (live?.skipIntro) {
              live.skipIntro();
            } else {
              // No scene yet: end the intro here, so the page is final and the session remembers it.
              introOver = true;
              root.dataset.intro = "done";
              chromeState.setLoading(null);
              rememberIntro();
            }
          });
      const intro: IntroOptions = {
        get play() {
          return !introOver;
        },
        fonts: document.fonts?.ready ?? Promise.resolve(),
        waited: () => performance.now() - startedAt,
        onChange: ({ phase, filled, at }) => {
          root.dataset.intro = phase;
          if (at && countRef.current) {
            // The canvas is the viewport; the count sits in the hero, which starts at its top. It moves from its CSS place by
            // a translate, not its box: a box that moved under the visitor's eyes is a layout shift (e2e/tiers.spec).
            const el = countRef.current;
            el.style.setProperty("--idx", `${(at[0] * box.width - el.offsetLeft).toFixed(1)}px`);
            el.style.setProperty("--idy", `${(at[1] * box.height - el.offsetTop).toFixed(1)}px`);
          }
          chromeState.setLoading(phase === "load" ? filled : null);
          if (phase === "done") {
            introOver = true;
            rememberIntro();
            stopSkip();
          }
        },
      };

      // Below 900 px the canvas is the hero's box and moves with the page (scene.css), so a pointer is read against where it
      // stands now; a fixed canvas keeps the box measured on resize.
      const ndc = (x: number, y: number, within?: CanvasBox): [number, number] => {
        // 900: the site's `wide:` breakpoint (eras/camera NARROW, not imported here: the css tier ships no WebGL code).
        const b = within ?? (window.innerWidth < 900 ? canvas.getBoundingClientRect() : box);
        return [((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2];
      };

      const onCell = (event: CellEvent) => {
        const { index } = event.cell;
        if (event.kind === "enter") {
          hot = index;
          chromeState.setCell({ index, title: event.cell.title });
          if (event.cell.slug) root.dataset.cellHover = "";
          const plan = document.querySelector(`[data-plan-cell="${index}"]`);
          if (plan) {
            plan.setAttribute("data-hot", "");
            lit.add(plan);
          }
        } else if (event.kind === "press") {
          // A solid cell dies and its project panel assembles. A dead cell plays the same transition
          // and reopens the project, without counting another kill.
          const { slug } = event.cell;
          if (!slug) return;
          const origin = pointer ? ([pointer.x, pointer.y] as const) : undefined;
          // The controller records the kill and announces it (`pk:kill`, see onKill) once the navigation really starts.
          transition({ href: `/work/${slug}`, origin, slug, ret: "plan" });
        } else if (event.kind === "leave") {
          if (hot === index) {
            hot = null;
            chromeState.setCell(null);
            delete root.dataset.cellHover;
          }
          const plan = document.querySelector(`[data-plan-cell="${index}"]`);
          if (plan) {
            plan.removeAttribute("data-hot");
            lit.delete(plan);
          }
        }
      };

      // A new kill, from the cube, the plan view or a Work row: the scene plays its environment's response,
      // scaled to the transition's total. Other modes (reduced motion, a cut) only mark the cell dead.
      const onKill = (event: Event) => {
        const { mode, cell, total } = (event as CustomEvent<KillDetail>).detail;
        if (mode === "curtain") live?.kill?.(cell, { total });
      };
      window.addEventListener(KILL_EVENT, onKill);

      const toRect = (e: Pick<DOMRect, "left" | "top" | "right" | "bottom">, offsetY: number, within?: CanvasBox): NdcRect => {
        const [x0, y1] = ndc(e.left, e.top + offsetY, within);
        const [x1, y0] = ndc(e.right, e.bottom + offsetY, within);
        return { x0, y0, x1, y1 };
      };
      /** The screen, as a fixed canvas's box: inset 0, so the viewport without its scrollbar. */
      const screenBox = (): CanvasBox => ({ left: 0, top: 0, width: document.documentElement.clientWidth, height: document.documentElement.clientHeight });
      // The hero's boxes (where they sit with the page at the top) and its height are measured when one of them, the hero or
      // the canvas resizes, and when a scene arrives: never on a scroll, where a read forces whatever style and layout the
      // frame has pending (the #roles spike of round 2).
      let boxes: { left: number; top: number; right: number; bottom: number }[] = [];
      let heroHeight = 0;
      const measure = () => {
        const y = window.scrollY;
        boxes = safeElements
          .map((el) => el.getBoundingClientRect())
          .filter((e) => e.width > 0 && e.height > 0)
          .map((e) => ({ left: e.left, top: e.top + y, right: e.right, bottom: e.bottom + y }));
        heroHeight = hero?.offsetHeight ?? 0;
      };

      // The eyebrow, headline, lead and plan view stay quiet: one zone each, in the canvas's NDC.
      const updateSafeZone = (hidden: boolean) => {
        if (!live?.setSafeZone || !box.width || !box.height) return;
        const y = window.scrollY;
        live.setSafeZone(hidden ? null : boxes.map((e) => toRect(e, -y)));
      };
      // Where the same boxes sit with the page at the top, for the scene's framing choice.
      const updateFraming = () => {
        if (!live?.setFraming || !box.width || !box.height) return;
        live.setFraming(boxes.map((e) => toRect(e, 0)));
      };

      // The scroll response runs over the hero's own height; past it, or once under 10%
      // of the hero is on screen, the scene is at its end state and the loop parks.
      /** The end state has been sent with the hero gone and Contact's cube off screen: a scroll changes nothing until one returns. */
      let parked = false;
      const onScroll = () => {
        const done = heroGone && !finaleOn;
        if (done && parked) return;
        parked = done;
        const height = heroHeight || box.height;
        const progress = heroGone ? 1 : height > 0 ? Math.min(1, Math.max(0, window.scrollY / height)) : 0;
        live?.setScroll?.(progress, height);
        updateSafeZone(progress >= 1);
        const r = finaleOn && finaleBox ? finaleBox.getBoundingClientRect() : null;
        // The finale is drawn on a fixed canvas, the screen: below 900 px the canvas is the hero's box until the finale
        // turns it fixed (data-finale), so its rect is read against the screen, not the box the canvas has now.
        live?.setFinale?.(r && r.width > 0 && r.height > 0 ? toRect(r, 0, window.innerWidth < 900 ? screenBox() : undefined) : null);
      };
      /** The scroll response again after something it reads has changed: a size, the hero or Contact in or out, a scene. */
      const refresh = () => {
        parked = false;
        onScroll();
      };
      // An attribute (`data-hidden:invisible`), not an inline style, as the era stage's `data-shown` (director.ts).
      const showCanvas = () => {
        canvas.toggleAttribute("data-hidden", heroGone && !finaleOn);
      };

      const interactive = (target: EventTarget | null) =>
        target instanceof Element && target.closest(INTERACTIVE) !== null;

      const onPointerMove = (event: PointerEvent) => {
        if (!live) return;
        if (event.pointerType === "touch") return; // a touch drag is a scroll
        pointer = { x: event.clientX, y: event.clientY, type: event.pointerType };
        const [x, y] = ndc(event.clientX, event.clientY);
        live.setPickable?.(!interactive(event.target));
        live.setPointer?.(x, y, true);
        if (press && !press.dragging && Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_THRESHOLD) {
          press.dragging = true;
          live.drag?.("start");
          root.dataset.cellDrag = "";
          chromeState.setDragging(true);
        }
        if (press?.dragging) {
          live.drag?.("move", event.clientX - press.x, event.clientY - press.y);
          press.x = event.clientX;
          press.y = event.clientY;
        }
      };

      const onPointerDown = (event: PointerEvent) => {
        if (!live || event.button !== 0 || interactive(event.target)) return;
        const [x, y] = ndc(event.clientX, event.clientY);
        if (event.pointerType === "touch") {
          // A tap: aim at the touch point and let the next frame pick it.
          live.setPickable?.(true);
          live.setPointer?.(x, y, true);
          press = { x: event.clientX, y: event.clientY, dragging: false };
          return;
        }
        if (hot !== null) {
          press = { x: event.clientX, y: event.clientY, dragging: false };
          event.preventDefault(); // no text selection while orbiting
          // Keep the move and up events coming even if the pointer leaves the window mid-drag.
          if (event.target instanceof Element) {
            try {
              event.target.setPointerCapture(event.pointerId);
            } catch {
              /* a pointer that has already gone: the leave and blur handlers release the press */
            }
          }
        }
      };

      const endPress = (event: PointerEvent, cancelled: boolean) => {
        const current = press;
        press = null;
        if (!live || !current) return;
        if (current.dragging) {
          live.drag?.("end");
          delete root.dataset.cellDrag;
          chromeState.setDragging(false);
        } else if (!cancelled && !interactive(event.target)) {
          live.press?.();
        }
        if (event.pointerType === "touch") live.setPointer?.(0, 0, false);
      };
      const onPointerUp = (event: PointerEvent) => endPress(event, false);
      const onPointerCancel = (event: PointerEvent) => endPress(event, true);

      /** Ends a press without pressing the cell: the pointer left, or the window lost focus. */
      const releasePress = () => {
        if (press?.dragging) {
          live?.drag?.("end");
          delete root.dataset.cellDrag;
          chromeState.setDragging(false);
        }
        press = null;
      };
      const onPointerLeave = () => {
        pointer = null;
        releasePress();
        live?.setPointer?.(0, 0, false);
      };

      // The plan view and the cube are the same cells: hovering or focusing one lights the other.
      const planCell = (target: EventTarget | null) => {
        const el = target instanceof Element ? target.closest<HTMLElement>("[data-plan-cell]") : null;
        return el ? Number(el.dataset.planCell) : null;
      };
      const onPlanIn = (event: Event) => {
        const index = planCell(event.target);
        if (index !== null) live?.setHover?.(index);
      };
      const onPlanOut = (event: Event) => {
        if (planCell(event.target) !== null) live?.setHover?.(null);
      };

      const onVisibility = () => live?.setPaused?.(document.visibilityState === "hidden");

      const resizeObserver = new ResizeObserver(() => {
        box = canvas.getBoundingClientRect();
        measure();
        updateFraming();
        refresh();
      });
      const heroObserver = new IntersectionObserver(
        ([entry]) => {
          heroGone = entry.intersectionRatio < 0.1;
          // In every mode, reduced motion included (its still floor ignores scroll): Work has its own floor.
          showCanvas();
          refresh();
        },
        { threshold: [0, 0.1] },
      );
      if (hero) heroObserver.observe(hero);
      const finaleObserver = new IntersectionObserver(([entry]) => {
        finaleOn = entry.isIntersecting;
        showCanvas();
        refresh();
      });
      if (finaleBox) {
        finaleObserver.observe(finaleBox);
        resizeObserver.observe(finaleBox);
      }
      resizeObserver.observe(canvas);
      if (hero) resizeObserver.observe(hero);
      for (const el of safeElements) resizeObserver.observe(el);

      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerCancel);
      window.addEventListener("blur", onPointerLeave);
      root.addEventListener("pointerleave", onPointerLeave);
      document.addEventListener("pointerover", onPlanIn);
      document.addEventListener("pointerout", onPlanOut);
      document.addEventListener("focusin", onPlanIn);
      document.addEventListener("focusout", onPlanOut);
      document.addEventListener("visibilitychange", onVisibility);

      const controller: SceneController = mountScene(canvas, select, {
        attributes,
        options: { onCell, perf: params.has("perf"), quality, intro },
        onStatus: (status, renderer) => {
          live = renderer;
          hot = null;
          delete root.dataset.cellHover;
          canvas.dataset.stage = status;
          chromeState.setCell(null);
          if (status === "lost" && root.dataset.intro === "load") chromeState.setLoading(null);
          // WebGL is gone for good: the page falls back to the css tier's hero (and its intro).
          if (status === "off") {
            root.dataset.gl = "off";
            if (root.dataset.intro === "play") {
              // The scene died mid-tilt: nothing is left to play.
              root.dataset.intro = "done";
              rememberIntro();
            }
            stopCssHero ??= startCssHero();
          } else delete root.dataset.gl;
          if (renderer) {
            renderer.setKilled?.([...chromeState.get().killed]);
            box = canvas.getBoundingClientRect();
            measure();
            updateFraming();
            refresh();
            if (pointer) {
              const [x, y] = ndc(pointer.x, pointer.y);
              renderer.setPointer?.(x, y, true);
            }
          }
        },
      });

      return () => {
        window.removeEventListener(KILL_EVENT, onKill);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerCancel);
        window.removeEventListener("blur", onPointerLeave);
        root.removeEventListener("pointerleave", onPointerLeave);
        document.removeEventListener("pointerover", onPlanIn);
        document.removeEventListener("pointerout", onPlanOut);
        document.removeEventListener("focusin", onPlanIn);
        document.removeEventListener("focusout", onPlanOut);
        document.removeEventListener("visibilitychange", onVisibility);
        resizeObserver.disconnect();
        heroObserver.disconnect();
        finaleObserver.disconnect();
        canvas.removeAttribute("data-hidden");
        stopSkip();
        stopKilled();
        stopCssHero?.();
        chromeState.setCell(null);
        chromeState.setDragging(false);
        chromeState.setLoading(null);
        for (const el of lit) el.removeAttribute("data-hot");
        delete root.dataset.cellHover;
        delete root.dataset.cellDrag;
        controller.dispose();
      };
    };

    // Dynamic imports keep the WebGL code (renderer, shaders, stage) out of the
    // css tier's downloads; they load only once the tier check has passed.
    let cancelled = false;
    let teardown: (() => void) | null = null;
    const begin = () => {
      if (cancelled) return;
      // The probe found no WebGL2 that performs (software GL, blocked): same as the css tier,
      // and no context is ever created, so there is no switch from a scene to the css hero.
      if (document.documentElement.dataset.detected === "css") {
        canvas.dataset.stage = "off";
        // The css hero shows under html[data-gl="off"] (or the css tier); this page is another tier.
        document.documentElement.dataset.gl = "off";
        const stopHero = startCssHero();
        teardown = () => {
          stopHero();
          delete document.documentElement.dataset.gl;
        };
        return;
      }
      void Promise.all([import("./mountScene"), import("@/webgl/renderers"), import("@/webgl/core/stage")]).then(
        ([{ mountScene }, { heroRenderers }, { sceneAttributes }]) => {
          if (cancelled) return;
          teardown = start(mountScene, (theme) => heroRenderers[theme.renderer], sceneAttributes());
        },
      );
    };

    // The tier enhancer's probe runs right after hydration and sets data-detected; wait for it
    // (a page whose enhancer never ran starts anyway after a moment).
    let giveUp: number | undefined;
    const onDetected = () => {
      window.clearTimeout(giveUp);
      begin();
    };
    if (document.documentElement.dataset.detected) begin();
    else {
      window.addEventListener(DETECTED_EVENT, onDetected, { once: true });
      giveUp = window.setTimeout(onDetected, dur[6]);
    }

    return () => {
      cancelled = true;
      window.removeEventListener(DETECTED_EVENT, onDetected);
      window.clearTimeout(giveUp);
      teardown?.();
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" data-stage="pending" className="pk-stage pointer-events-none data-hidden:invisible fixed inset-0 -z-1 block h-full w-full" />
      {/* Until the scene says, where the cube stands over the era stage's plan (scene/camera.ts); below 900px, at the foot of
          the hero's slot. */}
      <p
        ref={countRef}
        aria-hidden="true"
        className="pk-intro-count pointer-events-none invisible absolute left-[71%] top-[53svh] z-1 m-0 text-right font-mono text-[length:clamp(56px,6.7vw,96px)] leading-none font-medium tracking-[-0.04em] whitespace-nowrap text-ink tabular-nums opacity-0 max-wide:left-1/2 max-wide:top-[calc(96px+var(--pk-hero-slot)/2)]"
      >
        <span ref={filledRef}>00</span>
        <span className="ml-[0.12em] align-[0.62em] text-[0.26em] tracking-[0.08em] text-muted">/ {CELL_COUNT}</span>
      </p>
    </>
  );
}
