import type { HeroRendererId } from "@/theme/themes";
import type { RendererFactory } from "../core/types";
import { createCubeSceneRenderer } from "./cubeScene";

/** Hero renderers by id. A theme picks one in src/theme/themes.ts. */
export const heroRenderers: Record<HeroRendererId, RendererFactory> = {
  cube: createCubeSceneRenderer,
};

export { createLatticeRenderer } from "./lattice";
