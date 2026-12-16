"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore, type ComponentProps } from "react";
import { keepTier, transition } from "./transition";

type Props = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
  /** The project the link opens: its cell dies, and its colour tints the curtain. */
  slug?: string;
  /** Which kind of link this is (a plan square, a Work row): Back puts focus on the same kind. */
  ret?: string;
  /** Plays the transition reversed (a link back out of a panel). */
  back?: boolean;
  /**
   * Prefetches the route only once the visitor shows intent (a pointer over it, a touch, focus), not as it scrolls into
   * view: for links on screen at load, whose prefetches would compete with the page's own requests (the plan view's 12).
   * The transition prefetches on the click as well (transition.ts).
   */
  prefetchOnIntent?: boolean;
};

const noSubscription = () => () => {};

/** A caller's own handler, then the prefetch. */
const andPrefetch =
  <E,>(own: ((event: E) => void) | undefined, prefetch: () => void) =>
  (event: E) => {
    own?.(event);
    prefetch();
  };

/**
 * `next/link` that plays the page transition before it navigates. `onNavigate` runs for client-side
 * navigations only (a modified click or a middle click goes to the browser untouched); the
 * controller prevents the default, runs the curtain (or the css tier's wipe), pushes the route and
 * opens again once the new page has painted. Where the transition cannot run (no curtain yet,
 * reduced motion outside the hic tier) the link navigates as a plain link, and without JavaScript
 * it is an ordinary anchor. On a page pinned with `?tier=`, the href gains it after mount so the
 * router prefetches the right tier.
 */
export function TransitionLink({ href, slug, back, ret, prefetchOnIntent, ...rest }: Props) {
  const router = useRouter();
  // The server and the first client render use `href`; after hydration the pinned tier is added.
  const target = useSyncExternalStore(
    noSubscription,
    () => keepTier(href),
    () => href,
  );
  const intent = () => router.prefetch(target);
  return (
    <Link
      href={target}
      {...rest}
      {...(prefetchOnIntent && {
        // On intent instead of in view, unless the caller asked for a prefetch of its own.
        prefetch: rest.prefetch ?? false,
        onPointerEnter: andPrefetch(rest.onPointerEnter, intent),
        onTouchStart: andPrefetch(rest.onTouchStart, intent),
        onFocus: andPrefetch(rest.onFocus, intent),
      })}
      data-transition-link=""
      data-return={ret}
      onNavigate={(event) => {
        if (transition({ href: target, slug, back, ret }, { native: true }) !== "native") event.preventDefault();
      }}
    />
  );
}
