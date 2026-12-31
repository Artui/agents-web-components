import { fillUiString } from "../../ui/fill_ui_string.js";
import { notice } from "./notice.js";
import { DEFAULT_NOTICES, type NoticeStrings } from "./notice_strings.js";
import type { SurfaceSet } from "./surface_set.js";

/** Draw each surface of `surfaces` afresh, and a notice for one under a catalog not held here. */
export function drawSurfaces(
  surfaces: SurfaceSet,
  strings: NoticeStrings = DEFAULT_NOTICES,
): HTMLElement[] {
  return [...surfaces.values()].map(({ surface, catalogId }) =>
    surface === null
      ? notice(fillUiString(strings.noticeCatalog, { catalog: catalogId }))
      : surface.draw(),
  );
}
