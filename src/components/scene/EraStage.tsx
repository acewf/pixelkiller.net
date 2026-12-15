"use client";

import { useEffect, useRef } from "react";
import type { ChapterId } from "@/content/career";
import { DETECTED_EVENT } from "@/components/tier/enhance";
import { dur } from "@/motion/tokens";

/**
 * The era stage (spec #28, 5.1): a fixed, opaque canvas under the page that draws the Datum floor, the plan and the
 * orange cell all through Work, each era built onto it by scroll, and the voxel hand-over between eras; and the props
 * layer between it and the page, where what stands on the floor is placed (SVG). Both are aria-hidden and never take a
 * pointer. The director (webgl/eras/director) is a dynamic import, so the css tier downloads none of it; the canvas is
 * mounted, remounted after a context loss and released like the cube's (mountScene).
 *
 * `data-drawn` says the canvas holds a frame for where the page is (or that there is no Work on screen to draw): the
 * html-in-canvas stage waits for it before it copies the page on Back.
 *
 * With `era` the stage is docked (a project page): the canvas and the props fill their parent box, and the director
 * draws that era alone at its peak build, not by scroll (EraEnv `fixed`).
 */
export function EraStage({ era }: { era?: ChapterId } = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const layer = propsRef.current;
    const root = document.documentElement;
    const work = era ? canvas?.parentElement : document.getElementById("work");
    if (!canvas || !layer || !work) return;
    const markDrawn = () => {
      if (canvas.dataset.drawn === undefined) canvas.dataset.drawn = "";
    };
    if (root.dataset.tier === "css") {
      canvas.dataset.stage = "off";
      markDrawn();
      return;
    }
    const sections = era ? [] : [...work.querySelectorAll<HTMLElement>("section[data-era]")];
    // Nothing of Work on screen: there is nothing to wait for.
    const box = work.getBoundingClientRect();
    if (box.bottom <= 0 || box.top >= window.innerHeight) markDrawn();

    const params = new URLSearchParams(location.search);
    const pinned = params.get("quality");
    const quality = pinned === "0" || pinned === "1" || pinned === "2" ? (Number(pinned) as 0 | 1 | 2) : undefined;

    let cancelled = false;
    let teardown: (() => void) | null = null;
    const begin = () => {
      if (cancelled) return;
      // No WebGL2 that performs: the page reads on the plain ground, and no context is ever created.
      if (root.dataset.detected === "css") {
        canvas.dataset.stage = "off";
        markDrawn();
        return;
      }
      void Promise.all([import("./mountScene"), import("@/webgl/eras/director")]).then(([{ mountScene, createStage }, director]) => {
        if (cancelled) return;
        const env = { work, sections, props: layer, onDrawn: markDrawn, createStage, fixed: era };
        const controller = mountScene(canvas, () => () => director.createEraRenderer(env), {
          attributes: director.eraAttributes(),
          options: { perf: params.has("perf"), quality },
          onStatus: (status) => {
            canvas.dataset.stage = status;
            if (status !== "on") markDrawn();
          },
        });
        teardown = () => controller.dispose();
      });
    };

    let giveUp: number | undefined;
    const onDetected = () => {
      window.clearTimeout(giveUp);
      begin();
    };
    if (root.dataset.detected) begin();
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
  }, [era]);

  return (
    <>
      {/* The large viewport (spec 8): a mobile toolbar that shows or hides leaves the box, and so the drawing buffer, as it
          is, rather than reallocating it on every frame of the toolbar's slide. */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-stage="pending"
        className="pk-era-stage pointer-events-none invisible data-shown:visible fixed inset-0 -z-2 block h-lvh w-full data-[stage=off]:hidden"
      />
      <div ref={propsRef} aria-hidden="true" className="pk-era-props pointer-events-none invisible data-shown:visible fixed inset-0 -z-1 overflow-hidden contain-strict" />
    </>
  );
}
