import type { RunRow } from "../../core/run_index.js";

/**
 * The one run of `runs` (newest first) that may be resumed in `threadId`, or `null`.
 *
 * Resuming writes the thread as that run left it plus one exchange, so any run but the thread's
 * newest would cut the turns after it. The newest decides alone: when it has no snapshot, the one
 * before it is not offered in its place. A server that names no threads is offered none.
 */
export function resumableRun(runs: readonly RunRow[], threadId: string): string | null {
  const newest = runs.find((run) => run.thread_id === threadId);
  return newest?.continuable === true ? newest.run_id : null;
}
