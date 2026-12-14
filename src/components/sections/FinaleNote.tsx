"use client";

import { useSyncExternalStore } from "react";
import { site } from "@/content/site";
import { chromeState } from "../chrome/chromeState";

const { scoreNote, scoreKilled, scoreNone } = site.contact;

const subscribe = (notify: () => void) => chromeState.subscribe(notify);
const count = () => chromeState.get().killed.size;
const server = () => -1;

/**
 * The finale's caption. The static line is prerendered and true for every visitor; the live count above it is
 * filled on the client (its line is reserved in the HTML, as the receipt's is), so first-render text is the same
 * on every tier.
 */
export function FinaleNote() {
  const n = useSyncExternalStore(subscribe, count, server);
  const live = n < 0 ? "" : n === 0 ? scoreNone : `${String(n).padStart(2, "0")} ${scoreKilled}`;
  return (
    <p className="pk-finale__note label-mono">
      <span className="pk-finale__count" aria-live="polite">{live}</span>
      <span>{scoreNote}</span>
    </p>
  );
}
