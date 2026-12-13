import { Cursor } from "./Cursor";
import { Grain } from "./Grain";
import { PointerEdge } from "./PointerEdge";
import { Readout } from "./Readout";
import { Registration } from "./Registration";
import { Ruler } from "./Ruler";

/** The page-wide detail layer: grain, corner marks, ruler, readout and the cursor. All decorative, none clickable. */
export function Chrome() {
  return (
    <>
      <Grain />
      <Registration />
      <Ruler />
      <Readout />
      <PointerEdge />
      <Cursor />
    </>
  );
}
