import { shownText } from "./shown_text.js";

/**
 * What a `start_session` or `delegate_to` call returns when it handed work to a
 * child: the child's agent and thread, the two things a link to it needs, and
 * the handle and name of the agent the work was given to.
 */
export interface ChildSessionReceipt {
  readonly agentId: string;
  readonly threadId: string;
  /** `null` from `start_session`, and from a server that does not send it yet. */
  readonly handle: string | null;
  /** `null` where the agent has no name that says more than its handle. */
  readonly shownName: string | null;
}

/** The tool that hands a task to an agent the person mentioned, by its `handle`. */
export const DELEGATE_TOOL = "delegate_to";

/**
 * The tools whose result is a receipt. `delegate_to`'s work is still queued, so
 * its `run_id` is null and its thread may hold nothing yet.
 */
const RECEIPT_TOOLS: ReadonlySet<string> = new Set(["start_session", DELEGATE_TOOL]);

/**
 * The receipt in a tool result, or `null` for anything else.
 *
 * Read off the result rather than off SUBAGENT_* events because a child session
 * runs headless in its own thread and sends none, and because the result is
 * the part that persists: the live settle and a restore read the same text, so
 * a reload links where the run did. A refusal is a different shape and returns
 * `null`, as does any text that is not JSON. Never throws.
 */
export function childSessionReceipt(
  toolName: string | null,
  content: string,
): ChildSessionReceipt | null {
  if (toolName === null || !RECEIPT_TOOLS.has(toolName)) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const {
    agent_id: agentId,
    thread_id: threadId,
    handle,
    shown_name: shownName,
  } = parsed as Record<string, unknown>;
  if (typeof agentId !== "string" || typeof threadId !== "string" || threadId === "") {
    return null;
  }
  const named = typeof handle === "string" && handle.trim() !== "";
  return { agentId, threadId, handle: named ? handle : null, shownName: shownText(shownName) };
}
