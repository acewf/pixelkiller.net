import { Cursor } from "./Cursor";
import { Grain } from "./Grain";
import { PointerEdge } from "./PointerEdge";
import { Readout } from "./Readout";
import { Registration } from "./Registration";
import { Ruler } from "./Ruler";
import { SoundToggle } from "./SoundToggle";

/** The page-wide detail layer: grain, corner marks, ruler, readout and the cursor. All decorative and none clickable, except the sound toggle, which shares the readout's chip. */
export function Chrome() {
  return (
    <>
      <Grain />
      <Registration />
      <Ruler />
      {/* The readout and the sound toggle share one chip, bottom right, on one baseline, clear of the corner cross. Below
          900px it moves up into the header, clear of the plan view at the fold: in the band under the MENU row (which
          ends at 62px; the chip starts a pixel below it and is 24px tall, filling the header's 88px), right-aligned with it, so neither it nor its hit area ever lies over the MENU summary or below the header. */}
      <div data-chrome-ink className="pk-hud pointer-events-none fixed right-[38px] bottom-[12px] z-91 isolate flex items-baseline gap-[8px] p-[6px] max-wide:top-[63px] max-wide:right-[calc(var(--pk-shell-pad)-4px)] max-wide:bottom-auto max-wide:items-center max-wide:p-0">
        <Readout />
        <SoundToggle />
      </div>
      <PointerEdge />
      <Cursor />
    </>
  );
}
