"use client";

import { useEffect } from "react";
import { settle } from "./enhance";

/** Runs the probe for a page served as css; see settle() for what it does with the answer. */
export function CssEnhancer() {
  useEffect(() => settle("css", { css: () => import("./stages/css") }), []);
  return null;
}
