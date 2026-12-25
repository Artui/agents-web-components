import { escapeUnits } from "./escape_units.js";

/**
 * A character a person cannot see, or that changes how the text around it reads: a control but a
 * tab, a line feed and the return of a Windows line break; a format or otherwise invisible
 * character, direction marks and zero-width joiners among them; and the two line separators.
 */
const UNSEEN = /\r(?!\n)|[^\P{Cc}\t\n\r]|[\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu;

/** `text` with each such character as its JSON escape, for a card that asks about a call. */
export function escapeUnseen(text: string): string {
  return text.replace(UNSEEN, escapeUnits);
}
