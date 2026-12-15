import { A2UI_CATALOG } from "./a2ui_catalog.js";
import type { A2uiHostCatalog } from "./a2ui_host_catalog.js";
import { CATALOG_COMPONENTS } from "./catalog_components.js";
import type { ComponentRenderer } from "./core/component_renderer.js";
import { isObject } from "./core/is_object.js";
import { renderImage } from "./display/render_image.js";

/** The catalog a chat posts, and what draws a surface of each catalog id. */
export interface RegisteredCatalog {
  readonly posted: object;
  readonly renderers: ReadonlyMap<string, Readonly<Record<string, ComponentRenderer>>>;
}

/**
 * The basic catalog, joined by the host's components under the host's id. One
 * catalog is posted because a server reads one; surfaces under the basic id
 * keep the basic renderers. Throws on a catalog that could not work, naming
 * `caller`, where the host gave it.
 *
 * With `blockRemoteImages`, the Image of every catalog asks it before it loads
 * a URL of another origin. The posted catalog is the same either way.
 */
export function hostCatalog(
  host: A2uiHostCatalog | undefined,
  caller = "registerA2ui",
  blockRemoteImages?: () => boolean,
): RegisteredCatalog {
  const components: Readonly<Record<string, ComponentRenderer>> = {
    ...CATALOG_COMPONENTS,
    Image: (component, scope) => renderImage(component, scope, blockRemoteImages),
  };
  const basic = [A2UI_CATALOG.catalogId, components] as const;
  if (host === undefined) {
    return { posted: A2UI_CATALOG, renderers: new Map([basic]) };
  }
  const problem = problemOf(host);
  if (problem !== null) {
    throw new Error(`${caller}: ${problem}`);
  }
  return {
    posted: {
      ...A2UI_CATALOG,
      catalogId: host.catalogId,
      components: { ...A2UI_CATALOG.components, ...host.components },
    },
    renderers: new Map([basic, [host.catalogId, { ...components, ...host.renderers }]]),
  };
}

function problemOf(host: A2uiHostCatalog): string | null {
  if (!isObject(host)) {
    return "the host catalog must be an object";
  }
  const { catalogId, components, renderers } = host;
  if (typeof catalogId !== "string" || catalogId.trim() === "") {
    return "the host catalog needs a catalogId";
  }
  if (catalogId === A2UI_CATALOG.catalogId) {
    return "the host catalog needs a catalogId of its own, not the basic catalog's";
  }
  if (!isObject(components)) {
    return "the host catalog needs components, an object of schemas by name";
  }
  if (!isObject(renderers)) {
    return "the host catalog needs renderers, an object of functions by name";
  }
  for (const name of new Set([...Object.keys(components), ...Object.keys(renderers)])) {
    if (Object.hasOwn(A2UI_CATALOG.components, name)) {
      return `the host component ${name} has the name of a basic one; give it another`;
    }
    if (!isObject(components[name])) {
      return `the host component ${name} has a renderer and no schema in components`;
    }
    if (typeof renderers[name] !== "function" || !Object.hasOwn(renderers, name)) {
      return `the host component ${name} has a schema and no renderer`;
    }
  }
  return null;
}
