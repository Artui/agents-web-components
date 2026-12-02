import { fillUiString } from "../fill_ui_string.js";

/**
 * The line naming the user's connector a call came from, read off the call's
 * `metadata.connector` (`{id, name, host}`, django-ag-ui 0.93.0 and later), or
 * `null` when the metadata names none.
 *
 * Takes the metadata raw, so a tool-call card reads its `TOOL_CALL_START`'s and
 * an approval card its interrupt's through the same reader. Keys beyond the
 * three are ignored, and a connector missing any of them is no connector: a
 * line without a name or a host says nothing a person could check. `template`
 * fills `{name}` and `{host}`, and the result is set as text, never markup,
 * since both are the user's own input and the remote server's.
 */
export function renderConnectorProvenance(metadata: unknown, template: string): HTMLElement | null {
  const connector = (metadata as { readonly connector?: unknown } | null | undefined)?.connector;
  if (typeof connector !== "object" || connector === null) {
    return null;
  }
  const { id, name, host } = connector as Readonly<Record<string, unknown>>;
  if (typeof id !== "string" || typeof name !== "string" || typeof host !== "string") {
    return null;
  }
  const line = document.createElement("div");
  line.className = "connector-provenance";
  line.setAttribute("part", "connector-provenance");
  line.setAttribute("data-connector-id", id);
  line.textContent = fillUiString(template, { name, host });
  return line;
}
