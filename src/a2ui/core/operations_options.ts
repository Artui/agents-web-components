import type { SurfaceOptions } from "./surface.js";

/** What `applyOperations` builds surfaces with: the catalogs it holds and the surfaces' sinks. */
export type OperationsOptions = Omit<SurfaceOptions, "surfaceId" | "catalogId" | "components"> & {
  /** Each catalog id a surface may be created under, with the renderers that draw it. */
  readonly catalogs: ReadonlyMap<string, SurfaceOptions["components"]>;
};
