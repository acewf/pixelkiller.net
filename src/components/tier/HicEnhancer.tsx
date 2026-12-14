"use client";

import { useEffect } from "react";
import { settle } from "./enhance";

/** Runs the probe for a page served as hic; see settle() for what it does with the answer. */
export function HicEnhancer() {
  useEffect(() => settle("hic", { hic: () => import("./stages/hic"), overlay: () => import("./stages/overlay"), css: () => import("./stages/css") }), []);
  return null;
}
