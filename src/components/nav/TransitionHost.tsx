"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { restoreKilled } from "@/components/chrome/killed";
import { notifyRoute, registerRouter, resetTransition, routeChanged } from "./transition";

/**
 * Connects the transition controller to the router. It hands over the router, tells the controller
 * when a new route has painted, shows the reversed reveal when the browser's Back or Forward changed
 * the route, and clears a transition that a bfcache restore left half-way. Also holds the polite live
 * region that announces the new page.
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
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      registerRouter(null);
    };
  }, [router]);

  // Before the browser paints the new route: if no transition owns the change, cover it at once.
  // The previous route is kept by the controller, not here: a navigation remounts the layout's subtree.
  useLayoutEffect(() => routeChanged(pathname), [pathname]);

  // After it has painted (two frames): the controller may open the curtain.
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => notifyRoute(pathname));
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return <div role="status" aria-live="polite" className="sr-only" data-pk-live data-pk-keep />;
}
