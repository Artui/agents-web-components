import { messageOrigin } from "./message_origin.js";

/** A message a child session sent its parent: its report, or a question it asks. */
export interface ChildSessionMessage {
  readonly origin: "task_output" | "task_question";
  readonly agentName: string;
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
    threadId: typeof task["threadId"] === "string" ? task["threadId"] : "",
    body: task["body"],
    outcome: typeof task["outcome"] === "string" ? task["outcome"] : null,
  };
}
