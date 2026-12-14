/**
 * The intro plays once per session. A tiny script in the document head decides
 * before the first paint (so the css tier never flashes its cube) and writes
 * `data-intro` on <html>: "load" to play it, "done" to skip it (a repeat visit
 * in this session, or reduced motion). Without the attribute the page is in its
 * final state. The scene moves it on to "play" and "done". A page that plays it also gets `data-hold`, which stays:
 * the hero's headline is held wholly hidden and rises from there (globals.css).
 */

export const INTRO_KEY = "pk-intro";

export const INTRO_BOOT = `try{var d=document.documentElement;d.dataset.intro=matchMedia("(prefers-reduced-motion: reduce)").matches||sessionStorage.getItem("${INTRO_KEY}")?"done":"load";if(d.dataset.intro=="load")d.dataset.hold=""}catch(e){document.documentElement.dataset.intro="done"}`;

export function rememberIntro(): void {
  try {
    sessionStorage.setItem(INTRO_KEY, "1");
  } catch {
    /* storage is blocked: the intro simply plays again next time */
  }
}

/** Calls `skip` once on the first key or click (and only while the intro runs). Returns the cleanup. */
export function onSkip(skip: () => void): () => void {
  const handler = () => {
    cleanup();
    skip();
  };
  const cleanup = () => {
    window.removeEventListener("keydown", handler);
    window.removeEventListener("pointerdown", handler);
  };
  window.addEventListener("keydown", handler);
  window.addEventListener("pointerdown", handler);
  return cleanup;
}
