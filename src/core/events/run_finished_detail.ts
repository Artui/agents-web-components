import type { RunErrorDetail } from "./run_error_detail.js";
import type { ToolRun } from "./tool_run.js";

/** `detail` shape of the {@link RUN_FINISHED_EVENT} CustomEvent. */
export interface RunFinishedDetail {
  /**
   * The thread the run belonged to, fixed when its client was built. Not always
   * the thread on screen: a run stopped by a new chat or a thread switch still
   * reports once its request closes, and by then another thread is.
   */
  readonly threadId: string;
  /**
   * The `runId` of the {@link RUN_STARTED_EVENT} this ends. Absent when there was none: the
   * interaction ended before the server started a run, or the chat only found the run over.
   */
  readonly runId?: string;
  /** In settle order. Empty when the interaction called no tools. */
  readonly tools: readonly ToolRun[];
  /**
   * Every key announced during the interaction, de-duplicated, first-seen order.
   *
   * **This is the field that makes adoption one line** for a host already
   * listening here, and the `else` is the whole compatibility story:
   *
   * ```js
   * if (detail.invalidated.length > 0) refetchOnly(detail.invalidated);
   * else if (detail.tools.some((t) => t.side === "server")) refetchEverything();
   * ```
   *
   * Empty against a server that announces nothing, so an old server and a new
   * client fall through to the coarse refetch that shipped before either.
   */
  readonly invalidated: readonly string[];
  /**
   * How the interaction ended: `"completed"` when it ran to its end, `"stopped"`
   * when Stop, a new chat or a thread switch cut it off or the server cancelled
   * the run (a `RUN_FINISHED` whose outcome is `cancelled`), `"failed"` when the
   * agent reported an error, `"round-limit"` when it used all the rounds of page
   * tools one send may take (`data-max-tool-rounds`) and the person is offered to go
   * on: that is a further interaction, with an event of its own. Reported for a run the conversation has left
   * behind too, so a host can tell a cancelled run's late event from the live
   * run's own. A run the chat only found over reads `"completed"` when it was
   * cancelled or timed out, whose status the server gives as the same. A host should
   * ignore a value it does not know.
   */
  readonly outcome: "completed" | "stopped" | "failed" | "round-limit";
  /**
   * Why the run failed, present only when `outcome` is `"failed"`: the message,
   * and the code and HTTP status when the failure carried them. A host reads it
   * to tell a refused sign-in (`status` 401 or 403) from a timeout
   * (`code` `"timed_out"`) and show its own prompt. Absent for a run the chat
   * only found over, since the chat does not read the reason.
   */
  readonly error?: RunErrorDetail;
}
