import { fillUiString } from "../ui/fill_ui_string.js";
import { renderConnectorProvenance } from "../ui/progress/connector_provenance.js";
import type { UiStrings } from "../ui/ui_strings.js";
import type { McpAppConnector } from "./types.js";

/**
 * The lines drawn above a connector's view, outside its frame and in the
 * stage that goes fullscreen with it: whose view it is ("your" or "a shared"
 * connector, by `editable`), and, when the view asked to connect to domains
 * the host did not allow, which. Text only: the name and host are the user's
 * input and the remote server's, the domains the view's.
 */
export function renderViewProvenance(
  connector: McpAppConnector,
  refused: readonly string[],
  strings: UiStrings,
): HTMLElement {
  const box = document.createElement("div");
  box.className = "mcp-app-view-provenance";
  box.setAttribute("part", "mcp-app-provenance");
  const line = renderConnectorProvenance(
    { connector },
    {
      connectorProvenance: strings.connectorViewProvenance,
      connectorProvenanceShared: strings.connectorViewProvenanceShared,
    },
  ) as HTMLElement;
  box.append(line);
  if (refused.length > 0) {
    const note = document.createElement("div");
    note.className = "mcp-app-view-refused";
    note.setAttribute("part", "mcp-app-refused");
    note.textContent = fillUiString(strings.connectorViewRefusedDomains, {
      domains: refused.join(", "),
    });
    box.append(note);
  }
  return box;
}
