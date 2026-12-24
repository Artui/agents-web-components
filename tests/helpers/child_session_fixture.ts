/**
 * A child session's tool results, as the producer writes them.
 *
 * Generated, not written by hand: django-spec-agents 0.25.0's
 * `ChildSessionReceipt` and `ChildSessionRefusal`, serialised by pydantic-ai
 * 2.71.0's `dump_tool_return_content`, which is what both the live
 * `TOOL_CALL_RESULT` content and the persisted tool message carry. Regenerate
 * with `ChildSessionReceipt(agent_id="researcher", thread_id="child-thread-1",
 * run_id="child-run-1")` and `ChildSessionRefusal("max_depth", "a child here
 * would be 3 deep")` and diff.
 */
export const RECEIPT_CONTENT =
  '{"agent_id":"researcher","thread_id":"child-thread-1","run_id":"child-run-1","note":"The child session is running in its own thread. This is an acceptance receipt, not a result. Do not claim completion or invent findings. Its report will be delivered after it settles."}';

export const REFUSAL_CONTENT = '{"refused":"max_depth","reason":"a child here would be 3 deep"}';

/** The tool the receipt is the result of. */
export const START_SESSION = "start_session";

/**
 * `delegate_to`'s results, from a run of its `DelegationToolset` behind django-ag-ui
 * 0.123.0's endpoint (django-spec-agents 0.64.0, pydantic-ai 2.84.0), unedited. The
 * live `TOOL_CALL_RESULT` and the stored tool message carried the same string.
 * `run_id` is null because no worker has started. To regenerate, call the tool with a
 * handle the run's message mentioned, then with one it did not; the thread id differs.
 */
export const DELEGATE_RECEIPT_CONTENT =
  '{"agent_id":"assistant","thread_id":"7c91819433954a04b4bf2144069fc1a1","run_id":null,"note":"The child session is running in its own thread. This is an acceptance receipt, not a result. Do not claim completion or invent findings. Its report will be delivered after it settles."}';

export const DELEGATE_REFUSAL_CONTENT =
  '{"refused":"handle","reason":"\'nobody\' was not mentioned; only: researcher"}';

/** The thread the receipt above names. */
export const DELEGATE_THREAD_ID = "7c91819433954a04b4bf2144069fc1a1";

/** The tool a mention is handed on with. */
export const DELEGATE_TO = "delegate_to";
