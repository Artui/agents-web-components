import { attachCopyButtons } from "../excerpts/attach_copy_buttons.js";
import { fillUiString } from "../fill_ui_string.js";
import { renderMarkdown } from "../transcript/render_markdown.js";
import type { UiStrings } from "../ui_strings.js";
import { cutReport } from "./cut_report.js";

/** A message a child session sent its parent: its report, or a question it asks. */
export interface ChildSessionMessage {
  readonly origin: "task_output" | "task_question";
  readonly agentName: string;
  readonly threadId: string;
  readonly body: string;
  readonly outcome: string | null;
}

/** The `origin` django-spec-agents marks a woken thread's own line with. */
export const WAKE_ORIGIN = "wake";

/** The `metadata.origin` of a message no user wrote, or `null` when it names none. */
export function messageOrigin(metadata: unknown): string | null {
  const origin = (Object(metadata) as { origin?: unknown }).origin;
  return typeof origin === "string" ? origin : null;
}

/** The child's report or question a message's `metadata` marks, or `null` for any other. */
export function childSessionMessage(metadata: unknown): ChildSessionMessage | null {
  const origin = messageOrigin(metadata);
  if (origin !== "task_output" && origin !== "task_question") {
    return null;
  }
  const task = Object((Object(metadata) as { task?: unknown }).task) as Record<string, unknown>;
  if (typeof task["body"] !== "string") {
    return null;
  }
  return {
    origin,
    agentName: typeof task["agentName"] === "string" ? task["agentName"] : "",
    threadId: typeof task["threadId"] === "string" ? task["threadId"] : "",
    body: task["body"],
    outcome: typeof task["outcome"] === "string" ? task["outcome"] : null,
  };
}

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
  card.setAttribute("part", "child-report");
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
