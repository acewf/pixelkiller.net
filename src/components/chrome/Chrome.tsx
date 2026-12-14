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
          720px it moves up into the header row, clear of the plan view at the fold. */}
      <div data-chrome-ink className="pk-hud pointer-events-none fixed right-[38px] bottom-[12px] z-91 isolate flex items-baseline gap-[8px] p-[6px] max-tab:top-[4px] max-tab:right-[18px] max-tab:bottom-auto max-tab:items-center max-tab:py-[2px]">
        <Readout />
        <SoundToggle />
      </div>
      <PointerEdge />
      <Cursor />
    </>
  );
}
