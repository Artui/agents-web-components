import { fillUiString } from "../fill_ui_string.js";
import type { UiStrings } from "../ui_strings.js";

/** The hello for the person `user-name` names on `element`, or the one for nobody in particular. */
export function hello(element: Element, strings: UiStrings): string {
  const name = element.getAttribute("user-name")?.trim() ?? "";
  return name === "" ? strings.greetingNoName : fillUiString(strings.greeting, { name });
}
