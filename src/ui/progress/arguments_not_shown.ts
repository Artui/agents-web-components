import { fillUiString } from "../fill_ui_string.js";
import type { UiStrings } from "../ui_strings.js";

/**
 * The line on a card that asks which says that its list leaves `count` of the call's arguments
 * out, or null where it leaves out none. `toggle` is the View raw control the card puts beside it.
 *
 * It is empty while the raw text shows, which leaves out nothing. Empty and not hidden, so that a
 * button described by it is described by nothing then.
 */
export function argumentsNotShown(
  count: number,
  toggle: HTMLButtonElement,
  strings: Pick<UiStrings, "argumentNotShown" | "argumentsNotShown">,
): HTMLElement | null {
  if (count === 0) {
    return null;
  }
  const line = document.createElement("span");
  line.className = "arguments-not-shown";
  line.setAttribute("part", "arguments-not-shown");
  // Several cards ask at once in one shadow root.
  line.id = `arguments-not-shown-${Math.random().toString(36).slice(2)}`;
  const template = count === 1 ? strings.argumentNotShown : strings.argumentsNotShown;
  const words = fillUiString(template, { count });
  line.textContent = words;
  toggle.addEventListener("click", () => {
    line.textContent = toggle.getAttribute("aria-pressed") === "true" ? "" : words;
  });
  return line;
}
