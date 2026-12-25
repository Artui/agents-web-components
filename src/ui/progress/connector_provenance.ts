import { fillUiString } from "../fill_ui_string.js";
import type { UiStrings } from "../ui_strings.js";

/**
 * The line naming the connector a call came from, read off the call's
 * `metadata.connector` (`{id, name, host}`, a WC contract key, with
 * `editable`), or `null` when the metadata names none.
 *
 * Takes the metadata raw, so a tool-call card reads its `TOOL_CALL_START`'s and
 * an approval card its interrupt's through the same reader: the run says whose
 * connector it is, never the panel's list, so a chat without the panel says it
 * too. Only `editable: true` is the caller's own connector
 * (`connectorProvenance`); any other is a shared one
 * (`connectorProvenanceShared`). A connector missing its id, name or host is no
 * connector: a line without a name or a host says nothing a person could check.
 * The template fills `{name}` and `{host}`, and the result is set as text, never
 * markup, since both are the user's own input and the remote server's. `written`
 * rewrites both, for a card that asks about the call.
 */
export function renderConnectorProvenance(
  metadata: unknown,
  strings: Pick<UiStrings, "connectorProvenance" | "connectorProvenanceShared">,
  written: (text: string) => string = (text) => text,
): HTMLElement | null {
  const connector = (metadata as { readonly connector?: unknown } | null | undefined)?.connector;
  if (typeof connector !== "object" || connector === null) {
    return null;
  }
  const { id, name, host, editable } = connector as Readonly<Record<string, unknown>>;
  if (typeof id !== "string" || typeof name !== "string" || typeof host !== "string") {
    return null;
  }
  const line = document.createElement("div");
  line.className = "connector-provenance";
  line.setAttribute("part", "connector-provenance");
  line.setAttribute("data-connector-id", id);
  const template =
    editable === true ? strings.connectorProvenance : strings.connectorProvenanceShared;
  line.textContent = fillUiString(template, { name: written(name), host: written(host) });
  return line;
}
