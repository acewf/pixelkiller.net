import type { ReactNode } from "react";
import { site } from "@/content/site";

/**
 * Bottom-right mono readout. The static text comes from `site.chrome.readout`; `slot` is where the
 * cube scene will write its live values (kill count, hovered cell). The static
 * part hides below 720 px, the slot stays.
 */
export function Readout({ slot }: { slot?: ReactNode }) {
  return (
    <p aria-hidden="true" className="pk-chrome pk-readout">
      <span className="pk-readout__static">{site.chrome.readout}</span>
      {slot}
    </p>
  );
}
