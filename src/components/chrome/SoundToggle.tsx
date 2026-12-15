"use client";

import { useEffect, useRef, useState } from "react";
import { site } from "@/content/site";

const copy = site.chrome.sound;
/** The saved choice. Absent, unreadable or anything but "on" means off. */
export const SOUND_KEY = "pk-sound";

const read = (): boolean => {
  try {
    return localStorage.getItem(SOUND_KEY) === "on";
  } catch {
    return false;
  }
};

/**
 * `SOUND OFF` / `SOUND ON` (the visible text is the accessible name, so Label in Name holds) on the readout's baseline (beside the era number on mobile): a real button with aria-pressed. Sound is off until it is pressed,
 * and the choice is kept in localStorage. Only when it is on does the page import the sound module (and, through
 * it, the synth), so nothing audio-related loads for a visitor who leaves it off.
 */
export function SoundToggle() {
  const [on, setOn] = useState(false);
  /** Set by a press, so the sound module knows its start came with a user gesture. */
  const pressed = useRef(false);

  // The saved choice is read after hydration, so the server's markup (off) always matches.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only on the client
    setOn(read());
  }, []);

  useEffect(() => {
    if (!on) return;
    let stop = () => {};
    let cancelled = false;
    void import("@/audio/sound").then((mod) => {
      if (!cancelled) stop = mod.startSound({ pressed: pressed.current });
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [on]);

  const toggle = () => {
    const next = !on;
    pressed.current = true;
    try {
      localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    } catch {
      /* private mode: the choice lasts for this page only */
    }
    setOn(next);
  };

  return (
    // A 24px target (44px tall with its ::after), in the readout's ink (4.5:1 on its plate on every ground). Below 900px it is 17px tall in
    // the header's band, and its ::after spans the whole chip (chrome.css).
    <button
      type="button"
      className="pk-snd pointer-events-auto relative max-wide:static min-h-[24px] min-w-[24px] cursor-pointer border border-transparent px-[4px] py-[7px] max-wide:min-h-[17px] max-wide:py-[2px] font-mono text-[11px] leading-none tracking-[0.1em] uppercase focus-visible:outline-offset-[-1px] aria-pressed:underline aria-pressed:underline-offset-[3px]"
      aria-pressed={on}
      data-sound={on ? "on" : "off"}
      onClick={toggle}
    >
      {copy.label} {on ? copy.on : copy.off}
    </button>
  );
}
