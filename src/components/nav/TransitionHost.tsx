"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { chromeState } from "@/components/chrome/chromeState";
import { restoreKilled } from "@/components/chrome/killed";
import { notifyRoute, registerRouter, rememberHomeScroll, resetTransition, restoreHomeScrollOnLoad, routeChanged } from "./transition";

/** Marks the plan view's squares whose cell is dead (a hollow style in globals.css). */
function markDead(killed: ReadonlySet<number>): void {
  for (const el of document.querySelectorAll<HTMLElement>("[data-plan-cell]")) {
    if (killed.has(Number(el.dataset.planCell))) el.setAttribute("data-dead", "");
    else el.removeAttribute("data-dead");
  }
}

/**
 * Connects the transition controller to the router. It hands over the router, reports each route as it
 * renders and again once it has painted, shows the reversed reveal when the browser's Back or Forward
 * changed the route, and clears a transition that a bfcache restore left half-way. It also keeps the
 * plan view's dead squares in step with the killed set.
 */
export function TransitionHost() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    registerRouter(router);
    restoreKilled();
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) resetTransition();
    };
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("pagehide", rememberHomeScroll);
    const frame = requestAnimationFrame(restoreHomeScrollOnLoad);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("pagehide", rememberHomeScroll);
      registerRouter(null);
    };
  }, [router]);

  // Before the browser paints the new route: the controller keeps it inert, or covers it at once.
  // The previous route is kept by the controller, not here.
  useLayoutEffect(() => routeChanged(pathname), [pathname]);

  // After it has painted (two frames): the controller may open the curtain.
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => notifyRoute(pathname));
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  // The plan view is part of the home page: mark it again whenever the route or the killed set changes.
  useEffect(() => {
    markDead(chromeState.get().killed);
    let shown = chromeState.get().killed;
    const stop = chromeState.subscribe((snapshot) => {
      if (snapshot.killed === shown) return;
      shown = snapshot.killed;
      markDead(shown);
    });
    return () => void stop();
  }, [pathname]);

  return null;
}
