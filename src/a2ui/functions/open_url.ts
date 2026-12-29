import { offerLink } from "../../ui/transcript/offer_link.js";
import type { A2uiFunction } from "../core/a2ui_function.js";
import { safeUrl } from "../safe_url.js";

/**
 * `openUrl`: opens an http(s) URL or a same-host path in a new tab, from a user
 * gesture only, unless the host cancels the `ag-ui-link` fired from the surface
 * first. A refused URL never reaches the host.
 */
export const openUrl: A2uiFunction = (args, context) => {
  if (!context.userActivation) {
    throw new Error("openUrl needs a user gesture");
  }
  const href = safeUrl(args["url"]);
  if (href === null) {
    throw new Error("openUrl refused a URL that is not http or https");
  }
  if (offerLink(context.surface, { href, messageId: null })) {
    window.open(href, "_blank", "noopener,noreferrer");
  }
};
