import { argumentsNotShown } from "../progress/arguments_not_shown.js";
import type { UiStrings } from "../ui_strings.js";

/**
 * `toggle` with the line before it that says how many arguments a card's list leaves out, or
 * `toggle` alone where it leaves out none.
 */
export function notShownRow(
  toggle: HTMLButtonElement,
  count: number,
  strings: Pick<UiStrings, "argumentNotShown" | "argumentsNotShown">,
): HTMLElement {
  const line = argumentsNotShown(count, toggle, strings);
  if (line === null) {
    return toggle;
  }
  const row = document.createElement("div");
  row.className = "arguments-not-shown-row";
  row.setAttribute("part", "arguments-not-shown-row");
  row.append(line, toggle);
  return row;
}
