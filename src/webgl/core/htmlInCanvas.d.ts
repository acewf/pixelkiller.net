/**
 * The html-in-canvas API (Chrome 157+), as far as the hic stage uses it. Names checked against
 * the explainer and Chrome 158; see public/lab/HTML-IN-CANVAS.md. Types only: nothing here ships.
 * Every member is optional: a browser without the API has none of them, and the stage checks before it calls.
 */
interface CanvasPaintEvent extends Event {
  readonly changedElements: ReadonlyArray<Element>;
}

interface HTMLCanvasElement {
  /** `"drawable"` lays out the canvas's children so they can be drawn into it. */
  content?: string;
  onpaint?: ((this: HTMLCanvasElement, event: CanvasPaintEvent) => unknown) | null;
  /** Fires `paint` once on the next frame, even if nothing changed. */
  requestPaint?(): void;
  /** The element's snapshot size, in canvas pixels. */
  getElementImageDefaultSize?(element: Element): { width: number; height: number };
  /** Maps the element's border box into canvas CSS pixels, for hit testing and the accessibility tree. */
  updateElementGeometry?(element: Element, options: { canvasTransform: DOMMatrix; canvasClip?: DOMRect; preserveHitTestOrder?: boolean }): void;
  clearElementGeometry?(element: Element): void;
}

interface WebGL2RenderingContext {
  /** Does not allocate: call `texImage2D(..., null)` first. */
  texElementSubImage2D?(target: number, level: number, xoffset: number, yoffset: number, element: Element): void;
}
