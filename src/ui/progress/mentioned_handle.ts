import { DELEGATE_TOOL } from "./child_session_receipt.js";

/**
 * The handle a `delegate_to` call hands its task to, which is what the person typed
 * after the `@`, or `null` for any other call and for one that names nobody.
 *
 * For a receipt without a `handle`, from an older server: its `agent_id` is the
 * configuration the agent runs on, which several named agents may share. The arguments
 * are the model's, so it is only ever set as text.
 */
export function mentionedHandle(
  toolName: string | null,
  args: Readonly<Record<string, unknown>>,
): string | null {
  const handle = toolName === DELEGATE_TOOL ? args["handle"] : undefined;
  return typeof handle === "string" && handle.trim() !== "" ? handle : null;
}
