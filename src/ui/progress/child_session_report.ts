import { attachCopyButtons } from "../excerpts/attach_copy_buttons.js";
import { renderMarkdown } from "../transcript/render_markdown.js";
import type { UiStrings } from "../ui_strings.js";
import type { ChildSessionMessage } from "./child_session_message.js";
import { cutReport } from "./cut_report.js";
import { wordChildReport } from "./word_child_report.js";

/**
 * The card a child's report or question draws as, its link opening the child's thread.
 *
 * The body is another model's output, so it takes the answers' own path: sanitised
 * markdown, images only with the element's `allowImages`, a copy button on each code
 * block. A long report is cut (see {@link cutReport}); a question always shows whole.
 * `agentName` is the name shown for the child's agent; the link carries its id.
 */
export function renderChildSessionMessage(
  message: ChildSessionMessage,
  strings: UiStrings,
  allowImages: boolean,
  agentName: string,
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
  const title = document.createElement("div");
  title.className = "child-report-title";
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
    card.append(link);
  }
  wordChildReport(card, message, strings, agentName);
  return card;
}
