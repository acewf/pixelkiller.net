"use client";

import { useEffect } from "react";
import { settle } from "./enhance";

/** Runs the probe for a page served as overlay; see settle() for what it does with the answer. */
export function OverlayEnhancer() {
  useEffect(() => settle("overlay", { overlay: () => import("./stages/overlay"), css: () => import("./stages/css") }), []);
  return null;
}
