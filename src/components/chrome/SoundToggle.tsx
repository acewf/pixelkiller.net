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
 * `SND OFF` / `SND ON` on the readout's baseline (beside the era number on mobile): a real button with aria-pressed. Sound is off until it is pressed,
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
    <button type="button" className="pk-snd" aria-pressed={on} data-sound={on ? "on" : "off"} onClick={toggle}>
      <span className="sr-only">{copy.name}</span>
      <span aria-hidden="true">
        {copy.label} {on ? copy.on : copy.off}
      </span>
    </button>
  );
}
