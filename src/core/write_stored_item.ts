/**
 * Whether its owner has warned about a refused write yet. Each store and each
 * storage scope holds one, so an origin-wide, persistent refusal (a full quota
 * stays full) warns once per owner, not once per persisted turn or, on the
 * resize path, per keystroke.
 */
export interface WriteFailureReport {
  reported: boolean;
}

/**
 * `sessionStorage.setItem` that survives a store which refuses to write.
 *
 * `setItem` throws on an exhausted quota (a long conversation, or one turn
 * carrying a large tool result) and in privacy modes that deny storage
 * altogether. Every write here is a *durability* concern — surviving a reload —
 * and none of them is worth an exception, because of where they are called
 * from: the element persists the transcript from inside the run loop, so an
 * unguarded throw escapes as a run error and tells the user the agent failed
 * when nothing but the browser's storage did. On the cancel path it escapes as
 * an unhandled rejection instead.
 *
 * So a failed write loses the reload, never the conversation on screen, and
 * says so once per `report`; without one, it says so on every refusal.
 * Recovery is in the user's hands already: deleting the oversized thread from
 * the history drawer is a `removeItem`, which frees the quota.
 */
export function writeStoredItem(
  key: string,
  value: string,
  report: WriteFailureReport = { reported: false },
): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    if (report.reported) {
      return;
    }
    report.reported = true;
    console.warn(
      "<ag-ui-chat>: the browser refused a sessionStorage write — the quota is " +
        "full, or storage is disabled for this context. The conversation " +
        "continues, but it will not survive a page reload. Deleting a long " +
        "conversation from the history drawer frees the quota.",
    );
  }
}
