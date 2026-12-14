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
      <div className="pk-hud">
        <Readout />
        <SoundToggle />
      </div>
      <PointerEdge />
      <Cursor />
    </>
  );
}
