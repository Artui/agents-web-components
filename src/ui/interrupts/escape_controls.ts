import { escapeUnits } from "./escape_units.js";

/** A control that does not show: any but a tab, a line feed and the return of a Windows line break. */
const UNSEEN_CONTROL = /\r(?!\n)|[^\P{Cc}\t\n\r]/gu;

/** `text` with each control character a person cannot see as its JSON escape. */
export function escapeControls(text: string): string {
  return text.replace(UNSEEN_CONTROL, escapeUnits);
}
