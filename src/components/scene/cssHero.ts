import { CELL_COUNT } from "../../content/career";
import { createLoader } from "../../motion/loader";
import { dur } from "../../motion/tokens";
import { chromeState } from "../chrome/chromeState";
import { onSkip, rememberIntro } from "./introSession";

/** The plan view's squares: three cells per square (27 cells, 9 squares). */
const PER_SQUARE = CELL_COUNT / 9;

let started = false;

/**
 * The css tier's hero (also the fallback when WebGL is gone): the two-layer
 * pointer parallax (cube 8 px, grid 4 px, in CSS from `--px` and `--py`), and the
 * intro, in which the plan grid fills as the page's real work completes (fonts,
 * the first frame) and then cross-fades to the SVG cube over dur-4.
 */
export function startCssHero(): () => void {
  if (started) return () => {};
  started = true;
  const root = document.documentElement;
  const hero = document.querySelector<HTMLElement>(".css-hero");
  const cleanups: (() => void)[] = [];

  // Parallax: fine pointers, motion allowed.
  if (hero && matchMedia("(pointer: fine)").matches && matchMedia("(prefers-reduced-motion: no-preference)").matches) {
    let frame = 0;
    let at = { x: 0, y: 0 };
    const apply = () => {
      frame = 0;
      hero.style.setProperty("--px", at.x.toFixed(3));
      hero.style.setProperty("--py", at.y.toFixed(3));
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      at = { x: (event.clientX / innerWidth) * 2 - 1, y: (event.clientY / innerHeight) * 2 - 1 };
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      at = { x: 0, y: 0 };
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerleave", onLeave);
    cleanups.push(() => {
      window.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
    });
  }

  // Intro: only when the head script asked for it.
  if (hero && root.dataset.intro === "load") {
    const squares = [...hero.querySelectorAll<HTMLElement>("[data-plan-square]")];
    const loader = createLoader(CELL_COUNT);
    let frame = 0;
    let finished = false;
    const timers: number[] = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      chromeState.setLoading(null);
      // A last flash, then the plan cross-fades to the cube, then the intro is over.
      timers.push(
        window.setTimeout(() => {
          root.dataset.intro = "play";
          timers.push(
            window.setTimeout(() => {
              root.dataset.intro = "done";
              rememberIntro();
            }, dur[4]),
          );
        }, dur[1]),
      );
    };
    const tick = () => {
      frame = 0;
      const now = performance.now() / 1000;
      if (!loader.begun) {
        loader.begin(now);
        loader.complete("compile"); // no shaders in this tier
      }
      const { filled, loadedAt } = loader.step(now);
      chromeState.setLoading(filled);
      squares.forEach((square, i) => {
        if (filled >= (i + 1) * PER_SQUARE) square.dataset.on = "";
      });
      loader.complete("frame");
      if (loadedAt !== null) finish();
      else frame = requestAnimationFrame(tick);
    };
    void Promise.resolve(document.fonts?.ready).then(() => loader.complete("fonts"), () => loader.complete("fonts"));
    const stopSkip = onSkip(() => loader.skip());
    frame = requestAnimationFrame(tick);
    cleanups.push(() => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
      stopSkip();
      if (!finished) chromeState.setLoading(null);
      else if (root.dataset.intro !== "done") root.dataset.intro = "done";
    });
  }

  return () => {
    started = false;
    cleanups.forEach((fn) => fn());
  };
}
