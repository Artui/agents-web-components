import { spinner } from "./spinner.js";

/** A line of text that says what is under way, with the spinner before it. */
export function busyLine(text: string): HTMLElement {
  const line = document.createElement("p");
  line.append(spinner(), text);
  return line;
}
