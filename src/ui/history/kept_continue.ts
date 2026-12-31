import type { Message, ToolMessage } from "@ag-ui/core";
import type { ContinueRecord } from "../../core/conversation_store.js";
import type { RunErrorDetail } from "../../core/events/run_error_detail.js";
import { toolCallIds } from "../../core/utils.js";

/**
 * `kept` as a record of the turn `messages` ends at, or `null` when it is none: one that is not
 * shaped as a record, or a history that went on from there or never got there.
 */
export function keptContinue(kept: unknown, messages: readonly Message[]): ContinueRecord | null {
  const { ending, turn, results } = Object(kept) as Record<keyof ContinueRecord, unknown>;
  const ended = endingFrom(ending);
  if (ended === null || !Array.isArray(turn) || !Array.isArray(results)) {
    return null;
  }
  if (!results.every(isResult)) {
    return null;
  }
  const answered = new Set(results.map(({ toolCallId }) => toolCallId));
  let there = false;
  for (const message of messages) {
    if (message.subagentRunId !== undefined) {
      continue;
    }
    const calls = message.role === "assistant" ? toolCallIds(message.toolCalls) : [];
    const own =
      message.role === "tool"
        ? answered.has(message.toolCallId)
        : calls.some((id) => answered.has(id));
    there = own || (there && turn.includes(message.id));
  }
  return there ? { ending: ended, turn, results } : null;
}

function endingFrom(value: unknown): ContinueRecord["ending"] | null {
  const { limit, error } = Object(value) as { limit?: unknown; error?: unknown };
  if (typeof limit === "number") {
    return { limit };
  }
  const { message, code, status } = Object(error) as Record<keyof RunErrorDetail, unknown>;
  if (typeof message !== "string") {
    return null;
  }
  return {
    error: {
      message,
      ...(typeof code === "string" ? { code } : {}),
      ...(typeof status === "number" ? { status } : {}),
    },
  };
}

function isResult(value: unknown): value is ToolMessage {
  const { role, id, toolCallId, content } = Object(value) as Record<keyof ToolMessage, unknown>;
  return (
    role === "tool" &&
    typeof id === "string" &&
    typeof toolCallId === "string" &&
    (typeof content === "string" || Array.isArray(content))
  );
}
