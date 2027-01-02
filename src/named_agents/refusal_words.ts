import { fillUiString } from "../ui/fill_ui_string.js";
import type { NamedAgentsRefusal, NamedAgentsStrings } from "./types.js";

/** What a refusal reads: the page's string for its code, else the server's sentence, else our own. */
export function refusalWords(refusal: NamedAgentsRefusal, strings: NamedAgentsStrings): string {
  const own = refusal.code === null ? undefined : strings[`namedAgentRefused:${refusal.code}`];
  if (own !== undefined) {
    return fillUiString(own, refusal.params);
  }
  const isRefused = refusal.status === 401 || refusal.status === 403;
  return (
    refusal.message ?? (isRefused ? strings.namedAgentNotAllowed : strings.namedAgentSaveFailed)
  );
}
