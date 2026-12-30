import { fillUiString } from "../fill_ui_string.js";
import type { RoutinesRefusal } from "./routines_client.js";
import type { RoutinesStrings } from "./routines_strings.js";

/** What a refusal reads: the host's string for its code, else the server's words, else `fallback`. */
export function refusalInWords(
  refusal: RoutinesRefusal,
  strings: RoutinesStrings,
  fallback: string,
): string {
  const own = refusal.code === null ? undefined : strings[`routineRefused:${refusal.code}`];
  return typeof own === "string"
    ? fillUiString(own, refusal.params)
    : (refusal.message ?? fallback);
}
