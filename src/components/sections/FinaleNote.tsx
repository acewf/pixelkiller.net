"use client";

import { useSyncExternalStore } from "react";
import { site } from "@/content/site";
import { chromeState } from "../chrome/chromeState";

const { scoreNote, scoreKilled, scoreNone } = site.contact;

const subscribe = (notify: () => void) => chromeState.subscribe(notify);
const count = () => chromeState.get().killed.size;
const server = () => -1;

/**
 * The finale's caption. With nothing killed (and in the prerender, which is the same on every tier) it is the
 * invitation line alone; after a kill it is the live count over the static line.
 */
export function FinaleNote() {
  const n = useSyncExternalStore(subscribe, count, server);
  if (n <= 0) {
    return (
      <p className="pk-finale__note label-mono">
        <span>{scoreNone}</span>
      </p>
    );
  }
  return (
    <p className="pk-finale__note label-mono">
      <span className="pk-finale__count" aria-live="polite">{`${String(n).padStart(2, "0")} ${scoreKilled}`}</span>
      <span>{scoreNote}</span>
    </p>
  );
}
