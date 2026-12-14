"use client";

import { useEffect, useRef } from "react";
import { chromeState } from "@/components/chrome/chromeState";
import { ScoreCube } from "./ScoreCube";

/**
 * Contact's finale (#28): the cube returns at the close as the visit's scoreboard, every cell in its era's colour,
 * the cells killed this session hollow. The WebGL tiers draw it on the hero's canvas, in this box (CubeStage); the
 * css tier, and a page whose WebGL is gone, show the SVG cube here instead.
 */
export function FinaleCube() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const paint = ({ killed }: { killed: ReadonlySet<number> }) => {
      for (const el of box.querySelectorAll<SVGElement>("[data-cell]")) el.toggleAttribute("data-killed", killed.has(Number(el.dataset.cell)));
    };
    paint(chromeState.get());
    const stop = chromeState.subscribe(paint);
    return () => {
      stop();
    };
  }, []);
  return (
    <div ref={ref} aria-hidden="true" data-finale-cube="" className="pk-finale pointer-events-none mx-auto aspect-[0.871] w-[clamp(200px,22vw,320px)] flex-none wide:mx-0">
      <ScoreCube variant="score" />
    </div>
  );
}
