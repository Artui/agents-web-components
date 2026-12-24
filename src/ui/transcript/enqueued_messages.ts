import { PYDANTIC_AI_ACTIVITY_TYPE } from "../../constants.js";
import { attachCopyButtons } from "../excerpts/attach_copy_buttons.js";
import { renderModelFile } from "../model_files/model_file.js";
import {
  type ChildSessionMessage,
  childSessionMessage,
} from "../progress/child_session_message.js";
import { renderRunNotice } from "../progress/run_notice.js";
import type { UiStrings } from "../ui_strings.js";
import { renderMarkdown } from "./render_markdown.js";

/**
 * Draw the messages pydantic-ai's adapter reports a run took in while it was
 * working (`RunContext.enqueue`): user bubbles under one caption, and the text
 * and files of another model's answer.
 *
 * `content` is `{ messages }`, AG-UI messages as the adapter dumps them. Of a
 * user message only the text is drawn, as text and never as HTML: a string
 * `content`, or the `text` of each `{ type: "text" }` part. A file is an
 * activity among them, and is drawn as one sent on its own is, by
 * {@link renderModelFile}; one the server has since cleaned out leaves the same
 * notice. A model's text is drawn as an answer's is, by {@link answerBubble}.
 * Anything else, an answer's citations and tool calls included, draws nothing,
 * and a list with nothing to draw is an empty fragment (see
 * {@link ActivityRenderer}) rather than an empty caption.
 *
 * A child session's report or question (`metadata.origin` `task_output` or
 * `task_question`) is drawn as a card from the child, from its plain `body`,
 * never as the framed text the model saw; the caption is for user lines only. The
 * chat draws it, with `drawChild`, because it names the agent and may rename it.
 * That body is markdown, drawn as an answer's is, images under `allowImages` alone.
 *
 * The bubbles land inside the answer group the run is drawing, which is where
 * they were delivered, so the wrapper is a column of its own: that is what
 * keeps them right-aligned there.
 */
export function renderEnqueuedMessages(
  content: unknown,
  caption: string,
  strings: UiStrings,
  allowImages: boolean,
  drawChild: (message: ChildSessionMessage, allowImages: boolean) => Node,
): Node {
  const messages = recordOf(content)?.["messages"];
  const wrapper = document.createElement("div");
  wrapper.className = "enqueued-messages";
  wrapper.setAttribute("part", "enqueued-messages");
  let users = 0;
  for (const message of Array.isArray(messages) ? messages : []) {
    const record = recordOf(message);
    if (record?.["role"] === "activity") {
      wrapper.append(...fileNodes(record, strings));
    }
    if (record?.["role"] === "assistant") {
      const text = textOf(record["content"]);
      if (text.trim() !== "") {
        wrapper.append(answerBubble(text, strings, allowImages));
      }
    }
    if (record?.["role"] !== "user") {
      continue;
    }
    const child = childSessionMessage(record["metadata"]);
    if (child !== null) {
      wrapper.append(drawChild(child, allowImages));
      continue;
    }
    const text = textOf(record["content"]);
    if (text.trim() !== "") {
      wrapper.append(userBubble(text));
      users += 1;
    }
  }
  if (!wrapper.hasChildNodes()) {
    return document.createDocumentFragment();
  }
  if (users > 0) {
    const note = document.createElement("div");
    note.className = "enqueued-messages-note";
    note.setAttribute("part", "enqueued-messages-note");
    note.textContent = caption;
    wrapper.append(note);
  }
  return wrapper;
}

/** What a delivered activity draws: a model's file, the notice of a removed one, or nothing. */
function fileNodes(activity: Record<string, unknown>, strings: UiStrings): Node[] {
  switch (activity["activityType"]) {
    case PYDANTIC_AI_ACTIVITY_TYPE.FILE:
      return [renderModelFile(activity["content"], strings)];
    case PYDANTIC_AI_ACTIVITY_TYPE.STRIPPED_FILE:
      return [renderRunNotice("\u{1F4CE}", strings.modelFileRemoved, "model-file")];
    default:
      return [];
  }
}

/**
 * Another model's text, on the answers' own path: sanitised markdown, images only
 * with `allowImages`, a copy button on each code block. It is no answer of this
 * run's, so it has no action row, footer or citations.
 *
 * `message--restored` keeps it still under `data-text-animation="fade"`, as the
 * user's lines beside it are: a reload would otherwise replay the entrance.
 */
function answerBubble(text: string, strings: UiStrings, allowImages: boolean): HTMLElement {
  const bubble = document.createElement("div");
  bubble.className = "message message--assistant message--restored";
  bubble.setAttribute("part", "message message-assistant");
  bubble.innerHTML = renderMarkdown(text, { allowImages });
  attachCopyButtons(bubble, strings);
  return bubble;
}

function userBubble(text: string): HTMLElement {
  const bubble = document.createElement("div");
  bubble.className = "message message--user";
  bubble.setAttribute("part", "message message-user");
  bubble.textContent = text;
  return bubble;
}

function textOf(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  const parts: string[] = [];
  for (const part of content) {
    const record = recordOf(part);
    const text = record?.["text"];
    if (record?.["type"] === "text" && typeof text === "string") {
      parts.push(text);
    }
  }
  return parts.join("\n");
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}
