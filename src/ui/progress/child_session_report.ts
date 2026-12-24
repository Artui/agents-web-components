import { attachCopyButtons } from "../excerpts/attach_copy_buttons.js";
import { fillUiString } from "../fill_ui_string.js";
import { renderMarkdown } from "../transcript/render_markdown.js";
import type { UiStrings } from "../ui_strings.js";
import type { ChildSessionMessage } from "./child_session_message.js";
import { cutReport } from "./cut_report.js";

/**
 * The card a child's report or question draws as, its link opening the child's thread.
 *
 * The body is another model's output, so it takes the answers' own path: sanitised
 * markdown, images only with the element's `allowImages`, a copy button on each code
 * block. A long report is cut (see {@link cutReport}); a question always shows whole.
 */
export function renderChildSessionMessage(
  message: ChildSessionMessage,
  strings: UiStrings,
  allowImages: boolean,
): HTMLElement {
  const card = document.createElement("div");
  card.className = "child-report";
  const question = message.origin === "task_question" ? " child-report-question" : "";
  const failed = message.outcome === "failed" ? " child-report-failed" : "";
  card.setAttribute("part", `child-report${question}${failed}`);
  card.setAttribute("data-origin", message.origin);
  if (message.outcome !== null) {
    card.setAttribute("data-outcome", message.outcome);
  }
  const agent = { agent: message.agentName };
  const title = document.createElement("div");
  title.className = "child-report-title";
  title.textContent = fillUiString(
    message.origin === "task_output" ? strings.childReport : strings.childQuestion,
    agent,
  );
  const body = document.createElement("div");
  body.className = "child-report-body";
  body.setAttribute("part", "child-report-body");
  body.innerHTML = renderMarkdown(message.body, { allowImages });
  attachCopyButtons(body, strings);
  card.append(title, ...(message.origin === "task_output" ? cutReport(body, strings) : [body]));
  if (message.threadId !== "") {
    const link = document.createElement("button");
    link.type = "button";
    link.className = "child-report-link";
    link.setAttribute("part", "child-report-link");
    link.setAttribute("data-thread-id", message.threadId);
    link.setAttribute("data-agent-id", message.agentName);
    link.textContent = fillUiString(strings.childSessionOpen, agent);
    card.append(link);
  }
  return card;
}
