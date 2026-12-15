import { Cursor } from "./Cursor";
import { Grain } from "./Grain";
import { PointerEdge } from "./PointerEdge";
import { Readout } from "./Readout";
import { Registration } from "./Registration";
import { Ruler } from "./Ruler";

/** The page-wide detail layer: grain, corner marks, ruler, readout and the cursor. All decorative and none clickable. */
export function Chrome() {
  return (
    <>
      <Grain />
      <Registration />
      <Ruler />
      {/* The readout's chip, bottom right, clear of the corner cross. Below 900px it moves up into the header, clear of
          the plan view at the fold: in the band under the MENU row (which ends at 62px; the chip starts a pixel below it
          and is 17px tall, filling the header's 80px, the readout centred in it), right-aligned with it, so it never lies
          over the MENU summary or below the header. */}
      <div data-chrome-ink className="pk-hud pointer-events-none fixed right-[38px] bottom-[12px] z-91 isolate flex p-[6px] max-wide:top-[63px] max-wide:right-(--pk-shell-pad) max-wide:bottom-auto max-wide:h-[17px] max-wide:items-center max-wide:p-0">
        <Readout />
      </div>
      <PointerEdge />
      <Cursor />
    </>
  );
}
