/**
 * The css tier's transition: a clip-path wipe from the click point. The page is covered by a
 * circle that grows from the click over `dur-4`, the route swaps behind it, and the circle
 * shrinks back into the same point once the new page has painted. No WebGL.
 */
import { cssEase } from "@/motion/tokens";
import type { CurtainDriver, CurtainOptions } from "@/webgl/core/overlayStage";

/** Radius that reaches the farthest corner from `origin`. */
function reach(origin: readonly [number, number]): number {
  const dx = Math.max(origin[0], window.innerWidth - origin[0]);
  const dy = Math.max(origin[1], window.innerHeight - origin[1]);
  return Math.ceil(Math.hypot(dx, dy));
}

const shape = (origin: readonly [number, number], radius: number) => `circle(${radius}px at ${origin[0]}px ${origin[1]}px)`;

export function createCssWipe(): CurtainDriver {
  let el: HTMLElement | null = null;
  let running: Animation | null = null;

  const element = () => {
    if (!el) {
      el = document.createElement("div");
      el.className = "pk-wipe pointer-events-none fixed inset-0 z-60 bg-accent [&[hidden]]:hidden";
      el.setAttribute("aria-hidden", "true");
      el.hidden = true;
      document.body.append(el);
    }
    return el;
  };

  const sweep = async (from: number, to: number, o: CurtainOptions): Promise<boolean> => {
    const node = element();
    running?.cancel();
    node.hidden = false;
    const animation = node.animate(
      [{ clipPath: shape(o.origin, from) }, { clipPath: shape(o.origin, to) }],
      { duration: o.duration, easing: cssEase("inout"), fill: "forwards" },
    );
    running = animation;
    try {
      await animation.finished;
    } catch {
      return false; // cancelled by a reset
    }
    return true;
  };

  return {
    async cover(o) {
      return sweep(0, reach(o.origin), o);
    },
    async uncover(o) {
      const done = await sweep(reach(o.origin), 0, o);
      if (done) {
        running?.cancel();
        running = null;
        if (el) el.hidden = true;
      }
    },
    close(o) {
      const node = element();
      running?.cancel();
      running = null;
      node.hidden = false;
      node.style.clipPath = shape(o.origin, reach(o.origin));
    },
    reset() {
      running?.cancel();
      running = null;
      if (el) {
        el.hidden = true;
        el.style.clipPath = "";
      }
    },
  };
}
