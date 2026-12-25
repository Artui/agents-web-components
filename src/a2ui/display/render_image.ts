import { nameState } from "../../ui/name_state.js";
import type { A2uiComponent } from "../core/a2ui_component.js";
import type { SurfaceScope } from "../core/surface_scope.js";
import { safeUrl } from "../safe_url.js";
import { choice } from "./utils.js";

const VARIANTS = ["icon", "avatar", "smallFeature", "mediumFeature", "largeFeature", "header"];
const FITS = ["contain", "cover", "fill", "none", "scaleDown"];

/**
 * Image: `url` when it is http, https, an image data URL or a relative path on
 * the page's own host, else no source at all and the element hidden, so
 * nothing the agent names outside that list loads.
 *
 * While `blockRemote` answers true, asked each time the URL changes, a URL of
 * another origin than the page's is refused the same way. It is refused before
 * it becomes the source: an image out of the document loads too.
 */
export function renderImage(
  component: A2uiComponent,
  scope: SurfaceScope,
  blockRemote?: () => boolean,
): HTMLImageElement {
  const element = document.createElement("img");
  const variant = choice(component["variant"], VARIANTS, "mediumFeature");
  element.dataset["variant"] = variant;
  element.dataset["fit"] = choice(component["fit"], FITS, variant === "header" ? "cover" : "fill");
  nameState(element, "a2ui-image-avatar", variant === "avatar");
  element.alt = "";
  element.decoding = "async";
  element.referrerPolicy = "no-referrer";
  scope.watch(component["url"], (value) => {
    const url = imageUrl(value);
    const href = url !== null && blockRemote?.() && isRemote(url) ? null : url;
    element.hidden = href === null;
    if (href === null) {
      element.removeAttribute("src");
    } else {
      element.src = href;
    }
  });
  scope.watch(component["description"], (value) => {
    element.alt = typeof value === "string" ? value : "";
  });
  return element;
}

function imageUrl(value: unknown): string | null {
  const href = safeUrl(value, ["https:", "http:", "data:"]);
  return href !== null && /^data:/i.test(href) && !/^data:image\//i.test(href) ? null : href;
}

/**
 * Whether `href` is of another origin than the page. The page's is the window's,
 * not the document base's, which a base element can point at another host, nor
 * the location's, which a srcdoc frame has none of and a sandboxed one keeps.
 */
function isRemote(href: string): boolean {
  return !/^data:/i.test(href) && new URL(href).origin !== window.origin;
}
