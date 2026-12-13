/**
 * What stands on the Undrd floor (spec #28, 4.4): a generic three-axis mill's spindle (no machine-maker shapes or
 * badges) that drops in and rides the current pass, and a live G-code tag beside it. Plain DOM in the era stage's
 * props layer (aria-hidden), placed every frame by the era's module from the floor's own camera.
 */

/** Places a prop: a transform, an opacity, and hidden once it is all but gone. */
export function put(node: HTMLElement, x: number, y: number, alpha: number): void {
  node.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
  node.style.opacity = alpha.toFixed(3);
  node.style.visibility = alpha < 0.004 ? "hidden" : "visible";
}

const SPINDLE_SVG = `<svg viewBox="0 0 60 200" width="100%" height="100%" aria-hidden="true">
<g fill="#101417" stroke="#c9ccd0" stroke-width="1.2" stroke-linejoin="round"><rect x="9" y="2" width="42" height="92" rx="5"/><path d="M13 94H47L40 120H20Z"/><rect x="23" y="120" width="14" height="22" fill="#1a2024"/><rect x="26.5" y="142" width="7" height="58" fill="#8b9094" stroke="#ecedee"/></g>
<g stroke="#c9ccd0" stroke-width="1" opacity=".5"><path d="M16 14H44M16 22H44M16 30H44"/></g>
<clipPath id="pk-spindle-tool"><rect x="26.5" y="142" width="7" height="58"/></clipPath>
<g clip-path="url(#pk-spindle-tool)"><g class="pk-spindle__flute" stroke="#101417" stroke-width="1.6"><path d="M24 134l12 6M24 142l12 6M24 150l12 6M24 158l12 6M24 166l12 6M24 174l12 6M24 182l12 6M24 190l12 6M24 198l12 6"/></g></g>
<rect x="40" y="74" width="6" height="6" fill="#ff5b37"/><path d="M9 60H3V118L20 150" fill="none" stroke="#39d0c0" stroke-width="1.4"/></svg>`;

export interface Spindle {
  /** Sizes and places it with its tool tip at (x, y), `height` CSS px tall. */
  place(x: number, y: number, height: number, alpha: number): void;
  /** The flutes stop turning (feed hold, reduced motion). */
  hold(held: boolean): void;
  hide(): void;
  dispose(): void;
}

export function createSpindle(layer: HTMLElement): Spindle {
  const node = document.createElement("div");
  node.className = "pk-spindle";
  node.innerHTML = SPINDLE_SVG;
  layer.append(node);
  put(node, 0, 0, 0);
  return {
    place(x, y, height, alpha) {
      const width = height * 0.3;
      node.style.width = `${width.toFixed(1)}px`;
      node.style.height = `${height.toFixed(1)}px`;
      put(node, x - width / 2, y - height, alpha);
    },
    hold: (held) => node.toggleAttribute("data-hold", held),
    hide: () => put(node, 0, 0, 0),
    dispose: () => node.remove(),
  };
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
  node.className = "pk-tag";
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
