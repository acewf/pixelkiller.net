"use client";

import { useEffect, useRef } from "react";
import type { CellEvent, NdcRect, SceneRenderer } from "@/webgl/core/types";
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
 */
export function CubeStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (document.documentElement.dataset.tier === "css") {
      canvas.dataset.stage = "off";
      return;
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
      let live: SceneRenderer | null = null;
      let box = canvas.getBoundingClientRect();
      let pointer: { x: number; y: number; type: string } | null = null;
      /** The cell the scene reports under the pointer (or the plan view): drives cursor, drag and press. */
      let hot: number | null = null;
      let press: { x: number; y: number; dragging: boolean } | null = null;
      const lit = new Set<Element>();

      const ndc = (x: number, y: number): [number, number] => [
        ((x - box.left) / box.width) * 2 - 1,
        1 - ((y - box.top) / box.height) * 2,
      ];

      const onCell = (event: CellEvent) => {
        const { index } = event.cell;
        if (event.kind === "enter") {
          hot = index;
          root.dataset.cellHover = "";
          const plan = document.querySelector(`[data-plan-cell="${index}"]`);
          if (plan) {
            plan.setAttribute("data-hot", "");
            lit.add(plan);
          }
        } else if (event.kind === "leave") {
          if (hot === index) {
            hot = null;
            delete root.dataset.cellHover;
          }
          const plan = document.querySelector(`[data-plan-cell="${index}"]`);
          if (plan) {
            plan.removeAttribute("data-hot");
            lit.delete(plan);
          }
        }
      };

      // The headline and lead stay quiet: the union of their boxes, in the canvas's NDC.
      const updateSafeZone = (hidden: boolean) => {
        if (!live?.setSafeZone) return;
        let rect: NdcRect | null = null;
        if (!hidden) {
          let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
          for (const el of safeElements) {
            const e = el.getBoundingClientRect();
            if (!e.width || !e.height) continue;
            l = Math.min(l, e.left); t = Math.min(t, e.top); r = Math.max(r, e.right); b = Math.max(b, e.bottom);
          }
          if (r > l && box.width && box.height) {
            const [x0, y1] = ndc(l, t);
            const [x1, y0] = ndc(r, b);
            rect = { x0, y0, x1, y1 };
          }
        }
        live.setSafeZone(rect);
      };

      // One viewport of scroll is the whole scroll response; past it the scene parks.
      const onScroll = () => {
        const progress = box.height > 0 ? Math.min(1, Math.max(0, window.scrollY / box.height)) : 0;
        live?.setScroll?.(progress);
        updateSafeZone(progress >= 1);
        // A resting pointer is no longer over the same cell once the page moves under it.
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
        }
      };

      const endPress = (event: PointerEvent, cancelled: boolean) => {
        const current = press;
        press = null;
        if (!live || !current) return;
        if (current.dragging) {
          live.drag?.("end");
          delete root.dataset.cellDrag;
        } else if (!cancelled && !interactive(event.target)) {
          live.press?.();
        }
        if (event.pointerType === "touch") live.setPointer?.(0, 0, false);
      };
      const onPointerUp = (event: PointerEvent) => endPress(event, false);
      const onPointerCancel = (event: PointerEvent) => endPress(event, true);

      const onPointerLeave = () => {
        pointer = null;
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
        onScroll();
      });
      resizeObserver.observe(canvas);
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
        options: { onCell, perf: params.has("perf"), quality },
        onStatus: (status, renderer) => {
          live = renderer;
          hot = null;
          delete root.dataset.cellHover;
          canvas.dataset.stage = status;
          if (renderer) {
            box = canvas.getBoundingClientRect();
            onScroll();
            if (pointer) {
              const [x, y] = ndc(pointer.x, pointer.y);
              renderer.setPointer?.(x, y, true);
            }
          }
        },
      });

      return () => {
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
    void Promise.all([import("./mountScene"), import("@/webgl/renderers"), import("@/webgl/core/stage")]).then(
      ([{ mountScene }, { heroRenderers }, { SCENE_ATTRIBUTES }]) => {
        if (cancelled) return;
        teardown = start(mountScene, (theme) => heroRenderers[theme.renderer], SCENE_ATTRIBUTES);
      },
    );

    return () => {
      cancelled = true;
      teardown?.();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" data-stage="pending" className="pk-stage" />;
}
