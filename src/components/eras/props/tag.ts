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
  /** Its width in CSS px (0 before it has text), read from the page only when its count of letters has changed. */
  readonly width: number;
  colour(edge: string): void;
  hide(): void;
  dispose(): void;
}

/**
 * A tag's edge colour, and optionally its bright text and its plate (a light era's tag is navy on paper), and whether the
 * plate is solid (`data-solid`: a plate in a colour far from the ground under it, which at 72% takes that ground in).
 */
export function createTag(layer: HTMLElement, edge: string, look: { bright?: string; ground?: string; solid?: boolean } = {}): Tag {
  const node = document.createElement("div");
  node.className = "pk-tag pt-[5px] pr-[7px] pb-[5px] pl-[9px] tracking-[0.1em] whitespace-nowrap uppercase";
  node.style.setProperty("--tc", edge);
  if (look.bright) node.style.setProperty("--th", look.bright);
  if (look.ground) node.style.setProperty("--tb", look.ground);
  if (look.solid) node.dataset.solid = "";
  layer.append(node);
  put(node, 0, 0, 0);
  let html = "";
  let width = 0;
  /** Its count of letters, and the count its width was read for (-1: read while the page's fonts were loading). */
  let letters = 0;
  let read = 0;
  /** No wider than this (px), from its letters alone: the tag's 10 px mono caps advance under 8 px each (eras.css). */
  let bound = 0;
  // Reading the width lays the page out, in the middle of a frame, so it is read only when it is needed (by a caller,
  // or when a tag that shows could reach the edge it is kept inside), and only when its count of letters has changed:
  // its caps are mono, so as many letters are as wide. A counter's text changes on most frames of a build, its length
  // seldom.
  const measured = () => {
    if (letters !== read) {
      width = node.offsetWidth;
      read = document.fonts?.status === "loading" ? -1 : letters;
    }
    return width;
  };
  return {
    set(next) {
      if (next === html) return;
      html = next;
      node.innerHTML = next;
      letters = node.textContent?.length ?? 0;
      bound = letters * 8 + 24;
    },
    place(x, y, alpha, viewportWidth, narrow) {
      const edge = viewportWidth - (narrow ? 10 : 64);
      const free = alpha < 0.004 || x + bound <= edge;
      put(node, Math.max(8, free ? x : Math.min(x, edge - measured())), y, alpha);
    },
    get width() {
      return measured();
    },
    colour: (c) => node.style.setProperty("--tc", c),
    hide: () => put(node, 0, 0, 0),
    dispose: () => node.remove(),
  };
}
