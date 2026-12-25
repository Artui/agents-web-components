import type { ToolRun } from "./tool_run.js";

/** `detail` shape of the {@link MISSED_CALLS_EVENT} CustomEvent. */
export interface MissedCallsDetail {
  /** The thread the calls ran on, which a switch may have taken off the screen since. */
  readonly threadId: string;
  /**
   * Calls that ran and that no {@link RUN_FINISHED_EVENT} lists, in the order the thread
   * stores them; never empty. Also a call that a run cut off listed while it was still open, once
   * it ran, since the first event may have come before it wrote anything.
   */
  readonly tools: readonly ToolRun[];
}
