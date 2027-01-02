import { messageOrigin } from "./message_origin.js";
import { shownText } from "./shown_text.js";

/** A message a child session sent its parent: its report, or a question it asks. */
export interface ChildSessionMessage {
  readonly origin: "task_output" | "task_question";
  /** The configuration the child ran on, not the name a person knows its agent by. */
  readonly agentName: string;
  /** The named agent's handle and name, `null` where it has no name beyond its handle. */
  readonly agentHandle: string | null;
  readonly shownName: string | null;
  readonly threadId: string;
  readonly body: string;
  readonly outcome: string | null;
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
    agentHandle: shownText(task["agentHandle"]),
    shownName: shownText(task["shownName"]),
    threadId: typeof task["threadId"] === "string" ? task["threadId"] : "",
    body: task["body"],
    outcome: typeof task["outcome"] === "string" ? task["outcome"] : null,
  };
}
