import type { A2uiComponentSchema } from "./a2ui_component_schema.js";
import type { ComponentRenderer } from "./core/component_renderer.js";

/** A host's own components, added to the basic catalog's under the host's id. */
export interface A2uiHostCatalog {
  /**
   * The id surfaces are created under from now on, a URI the host owns. A stored
   * surface keeps the id it was drawn with, so a change that breaks one takes a
   * new id: a surface under an id no longer registered draws a notice.
   */
  readonly catalogId: string;
  /** What the agent is told of each component, by name. */
  readonly components: Readonly<Record<string, A2uiComponentSchema>>;
  /** What draws each component, under the same names. */
  readonly renderers: Readonly<Record<string, ComponentRenderer>>;
}
