"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { transition } from "./transition";

type Props = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
  /** The project the link opens: its cell dies, and its colour tints the curtain. */
  slug?: string;
  /** Plays the transition reversed (a link back out of a panel). */
  back?: boolean;
};

/**
 * `next/link` that plays the page transition before it navigates. `onNavigate` runs for client-side
 * navigations only (a modified click or a middle click goes to the browser untouched); the
 * controller prevents the default, runs the curtain (or the css tier's wipe), pushes the route and
 * opens again once the new page has painted. Where the transition cannot run (no curtain yet,
 * reduced motion outside the hic tier) the link navigates as a plain link, and without JavaScript
 * it is an ordinary anchor.
 */
export function TransitionLink({ href, slug, back, ...rest }: Props) {
  return (
    <Link
      href={href}
      {...rest}
      data-transition-link=""
      onNavigate={(event) => {
        if (transition({ href, slug, back }, { native: true })) event.preventDefault();
      }}
    />
  );
}
