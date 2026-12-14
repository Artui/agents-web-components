import { notice } from "./notice.js";
import type { SurfaceSet } from "./surface_set.js";

/** Draw each surface of `surfaces` afresh, and a notice for one under a catalog not held here. */
export function drawSurfaces(surfaces: SurfaceSet): HTMLElement[] {
  return [...surfaces.values()].map(({ surface, catalogId }) =>
    surface === null
      ? notice(`This surface uses the catalog ${catalogId}, which cannot be drawn here.`)
      : surface.draw(),
  );
}
