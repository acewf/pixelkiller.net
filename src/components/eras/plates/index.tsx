import type { ReactNode } from "react";
import type { ChapterId } from "@/content/career";
import { GamesysPlate } from "./GamesysPlate";
import { LedgerPlate } from "./LedgerPlate";
import { LeoBurnettPlate } from "./LeoBurnettPlate";
import { MobbitPlate } from "./MobbitPlate";
import { NovabasePlate } from "./NovabasePlate";
import { NutriPlate } from "./NutriPlate";
import { PkagePlate } from "./PkagePlate";
import { PlanPlate } from "./PlanPlate";
import { SquareEnixPlate } from "./SquareEnixPlate";
import { UndrdPlate } from "./UndrdPlate";

/** Each era's built state as one SVG, where the era stage does not run (the plain plan until an era has its own). */
const PLATES: Partial<Record<ChapterId, () => ReactNode>> = {
  undrd: () => <UndrdPlate />,
  ledger: () => <LedgerPlate />,
  "square-enix": () => <SquareEnixPlate />,
  gamesys: () => <GamesysPlate />,
  "nutri-ventures": () => <NutriPlate />,
  mobbit: () => <MobbitPlate />,
  "leo-burnett": () => <LeoBurnettPlate />,
  pkage: () => <PkagePlate />,
  novabase: () => <NovabasePlate />,
};

/** An era's plate: Work's in the css tier, and a project panel's scene wherever its stage has not drawn. */
export const eraPlate = (id: ChapterId): ReactNode => PLATES[id]?.() ?? <PlanPlate />;
