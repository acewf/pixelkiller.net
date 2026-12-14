"use client";

import { useEffect, useState } from "react";
import { DETECTED_EVENT } from "./enhance";
import { formatReceipt } from "./formatReceipt";

/**
 * Footer receipt: how this page was delivered. The text is filled in on the client (Server-Timing
 * is only visible there); the line's height is reserved in the prerendered HTML so nothing shifts.
 */
export function Receipt() {
  const [text, setText] = useState("");
  useEffect(() => {
    const read = () => {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const html = document.documentElement;
      const brands = (navigator as { userAgentData?: { brands: { brand: string; version: string }[] } }).userAgentData?.brands;
      const major = Number(brands?.find((b) => b.brand === "Chromium")?.version) || null;
      const line = formatReceipt({
        timing: nav?.serverTiming ?? [],
        htmlTier: html.dataset.tier,
        run: html.dataset.runTier,
        major,
      });
      if (line) setText(line);
    };
    read();
    // The probe's finding arrives after hydration; it may correct the tier downward.
    window.addEventListener(DETECTED_EVENT, read);
    return () => window.removeEventListener(DETECTED_EVENT, read);
  }, []);
  return <p className="label-mono hidden min-h-[1lh] w-full text-muted md:block">{text}</p>;
}
