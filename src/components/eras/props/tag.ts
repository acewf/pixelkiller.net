/**
 * What every era's props are placed with: `put`, and a tag (a line of mono text with an edge, standing on the floor
 * beside an era's object; aria-hidden in the props layer). Its own module, so an era that needs a tag does not also
 * download Undrd's spindle.
 */

/** What `put` last wrote on each node, so a prop that has not moved costs no style write (and no restyle). */
const placed = new WeakMap<HTMLElement, { transform: string; opacity: string; visibility: string }>();

/** Places a prop: a transform, an opacity, and hidden once it is all but gone. Writes only what changed. */
export function put(node: HTMLElement, x: number, y: number, alpha: number): void {
  const transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
  const opacity = alpha.toFixed(3);
  const visibility = alpha < 0.004 ? "hidden" : "visible";
  let last = placed.get(node);
  if (!last) placed.set(node, (last = { transform: "", opacity: "", visibility: "" }));
  if (last.transform !== transform) node.style.transform = last.transform = transform;
  if (last.opacity !== opacity) node.style.opacity = last.opacity = opacity;
  if (last.visibility !== visibility) node.style.visibility = last.visibility = visibility;
}

export interface Tag {
  /** Sets its text (`<b>` marks the bright part); does nothing when it has not changed. */
  set(html: string): void;
  /** Places its left edge at x, kept inside the viewport and clear of the rail at the right. */
  place(x: number, y: number, alpha: number, viewportWidth: number, narrow: boolean): void;
  /** Its width in CSS px, as measured when its text was last set (0 before). */
  readonly width: number;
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
    get width() {
      return width;
    },
    colour: (c) => node.style.setProperty("--tc", c),
    hide: () => put(node, 0, 0, 0),
    dispose: () => node.remove(),
  };
}
