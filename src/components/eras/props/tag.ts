/**
 * What every era's props are placed with: `put`, and a tag (a line of mono text with an edge, standing on the floor
 * beside an era's object; aria-hidden in the props layer). Its own module, so an era that needs a tag does not also
 * download Undrd's spindle.
 */

/** Places a prop: a transform, an opacity, and hidden once it is all but gone. */
export function put(node: HTMLElement, x: number, y: number, alpha: number): void {
  node.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
  node.style.opacity = alpha.toFixed(3);
  node.style.visibility = alpha < 0.004 ? "hidden" : "visible";
}

export interface Tag {
  /** Sets its text (`<b>` marks the bright part); does nothing when it has not changed. */
  set(html: string): void;
  /** Places its left edge at x, kept inside the viewport and clear of the rail at the right. */
  place(x: number, y: number, alpha: number, viewportWidth: number, narrow: boolean): void;
  colour(edge: string): void;
  hide(): void;
  dispose(): void;
}

/** A tag's edge colour, and optionally its bright text and its plate (a light era's tag is navy on paper). */
export function createTag(layer: HTMLElement, edge: string, look: { bright?: string; ground?: string } = {}): Tag {
  const node = document.createElement("div");
  node.className = "pk-tag pt-[5px] pr-[7px] pb-[5px] pl-[9px] tracking-[0.1em] whitespace-nowrap uppercase";
  node.style.setProperty("--tc", edge);
  if (look.bright) node.style.setProperty("--th", look.bright);
  if (look.ground) node.style.setProperty("--tb", look.ground);
  layer.append(node);
  put(node, 0, 0, 0);
  let html = "";
  let width = 0;
  return {
    set(next) {
      if (next === html) return;
      html = next;
      node.innerHTML = next;
      width = node.offsetWidth;
    },
    place(x, y, alpha, viewportWidth, narrow) {
      put(node, Math.max(8, Math.min(x, viewportWidth - width - (narrow ? 10 : 64))), y, alpha);
    },
    colour: (c) => node.style.setProperty("--tc", c),
    hide: () => put(node, 0, 0, 0),
    dispose: () => node.remove(),
  };
}
