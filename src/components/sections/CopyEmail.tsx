"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { chromeState } from "@/components/chrome/chromeState";
import type { Link } from "@/content/site";
import { dur } from "@/motion/tokens";

/** How long the readout says COPIED, and the status line keeps its announcement. */
const HOLD = dur[6] * 2;

/**
 * The email link. With a fine pointer a plain click copies the address; the readout answers COPIED, a short "Copied"
 * chip shows beside the address, and a status line announces it politely. On touch (a coarse pointer) a tap opens the
 * mail app, as a mailto link does. The link stays a mailto link, so a modified click, a browser without the clipboard
 * API, a refused write, or no JavaScript at all still opens the mail app.
 */
export function CopyEmail({ email, copied, notice, className }: { email: Link; copied: string; notice: string; className?: string }) {
  const [status, setStatus] = useState("");
  const timer = useRef(0);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      chromeState.setNotice(null);
    },
    [],
  );

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    if (!window.isSecureContext || !navigator.clipboard?.writeText) return;
    event.preventDefault();
    navigator.clipboard.writeText(email.href.replace(/^mailto:/, "")).then(
      () => {
        setStatus(copied);
        chromeState.setNotice(notice);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          setStatus("");
          chromeState.setNotice(null);
        }, HOLD);
      },
      () => {
        window.location.href = email.href;
      },
    );
  };

  return (
    <>
      <a href={email.href} data-event={email.event} onClick={onClick} className={className}>
        {email.label}
      </a>
      <span role="status" className="sr-only">
        {status}
      </span>
      {status && (
        <span
          aria-hidden="true"
          className="ms-3.5 inline-block bg-accent px-2 py-1 align-middle font-mono text-[13px] leading-none font-medium tracking-[0.08em] text-ground uppercase"
        >
          {notice}
        </span>
      )}
    </>
  );
}
