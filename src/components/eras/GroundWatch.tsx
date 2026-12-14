"use client";

import { useEffect } from "react";
import { watchGround } from "./ground";

/** Keeps the fixed chrome's ink readable on a page's light grounds (ground.ts), as the rail does on the home page. */
export function GroundWatch() {
  useEffect(() => watchGround(), []);
  return null;
}
