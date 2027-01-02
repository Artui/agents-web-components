import { fillUiString } from "../fill_ui_string.js";
import type { UiStrings } from "../ui_strings.js";
import type { ChildSessionMessage } from "./child_session_message.js";

/**
 * Word the title and the link of `card`, which draws `message`, with `agentName` for its agent.
 * A line that reads the same is left alone, so that a screen reader is not told it again.
 */
export function wordChildReport(
  card: Element,
  message: ChildSessionMessage,
  strings: UiStrings,
  agentName: string,
): void {
  const word = (selector: string, template: string): void => {
    const line = card.querySelector(selector);
    const text = fillUiString(template, { agent: agentName });
    if (line !== null && line.textContent !== text) {
      line.textContent = text;
    }
  };
  word(
    ".child-report-title",
    message.origin === "task_output" ? strings.childReport : strings.childQuestion,
  );
  word(".child-report-link", strings.childSessionOpen);
}
