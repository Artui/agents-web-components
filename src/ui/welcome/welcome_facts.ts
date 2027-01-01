import { readJsonAttribute } from "../../core/read_json_attribute.js";
import type { UiStrings } from "../ui_strings.js";

/** The controls of a chat that a line of its own is about. */
export interface ToldControls {
  /** Whether the chat has the chip that names the page and stops sharing it. */
  readonly place: boolean;
  /** Whether the chat asks for an OK in cards of its own. */
  readonly approvals: boolean;
}

/**
 * What a new person is told of the chat: the list in `data-welcome-facts`, else a line for each
 * control this chat has. Every chat has Stop, which is its Send button. With `needed`, a host's
 * empty list counts as none.
 */
export function welcomeFacts(
  element: Element,
  { welcomePlace, welcomeApproval, welcomeStop }: UiStrings,
  { place, approvals }: ToldControls,
  needed = false,
): readonly string[] {
  const own = hostFacts(element);
  return own === null || (needed && own.length === 0)
    ? [...(place ? [welcomePlace] : []), ...(approvals ? [welcomeApproval] : []), welcomeStop]
    : own;
}

/** The list in `data-welcome-facts`, or `null` for none and for anything but a JSON list. */
function hostFacts(element: Element): readonly string[] | null {
  const facts = readJsonAttribute(element, "data-welcome-facts");
  return Array.isArray(facts)
    ? facts.filter((fact): fact is string => typeof fact === "string" && fact.trim() !== "")
    : null;
}
