import { withCredentials } from "./utils.js";
import { type MaybeAsync, whenReady } from "./when_ready.js";

/** Headers for a request to `url`, read per request so rotated tokens and CSRF go with it. */
type HeadersFor = (url: string) => MaybeAsync<Record<string, string>>;

/** Live cookie policy, read per request; see `RemoteConversationStore`'s note. */
type CredentialsProvider = () => RequestCredentials | undefined;

/** One control a user can send a running sub-agent task. */
export type TaskControlAction =
  | { readonly kind: "steer"; readonly message: string }
  | { readonly kind: "answer"; readonly questionId: string; readonly answer: string }
  | { readonly kind: "cancel"; readonly force: boolean };

/**
 * What the server said to a control: accepted, or refused with its status and
 * the route's `reason` code (`null` when the body was not the route's JSON, as
 * from a server without the routes, or `status` 0 for a fault).
 */
export type TaskControlResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly status: number; readonly reason: string | null };

/**
 * The control routes django-ag-ui serves beside each thread, derived from
 * `data-threads-url` as {@link DetachedRuns} derives its two. Three act on a
 * task (0.91.0+) and one on any running delegation (0.114.0+):
 *
 * - `POST <url><id>/tasks/<task>/steer/` with `{"message"}`;
 * - `POST <url><id>/tasks/<task>/answer/` with `{"question_id", "answer"}`;
 * - `POST <url><id>/tasks/<task>/cancel/` with `{"force"}`;
 * - `POST <url><id>/delegations/<delegation>/stop/` with no body.
 *
 * Each is acknowledged with `202` and nothing a caller should draw: the task's
 * state arrives on the run's stream. Each request is sent once. A control is
 * not idempotent (a steer sent twice is two messages), so it is never retried,
 * on a `401` or otherwise.
 */
export class TaskControls {
  readonly #url: string;
  readonly #headers: HeadersFor;
  readonly #credentials: CredentialsProvider;

  private constructor(threadsUrl: string, headers: HeadersFor, credentials: CredentialsProvider) {
    this.#url = threadsUrl.endsWith("/") ? threadsUrl : `${threadsUrl}/`;
    this.#headers = headers;
    this.#credentials = credentials;
  }

  /** The routes beside `threadsUrl`, or `null` when the element has none. */
  static from(
    threadsUrl: string | null,
    headers: HeadersFor,
    credentials: CredentialsProvider,
  ): TaskControls | null {
    return threadsUrl === null ? null : new TaskControls(threadsUrl, headers, credentials);
  }

  /** Send one control to the task `taskId` of the thread `threadId`. Never throws. */
  send(threadId: string, taskId: string, action: TaskControlAction): Promise<TaskControlResult> {
    return this.#post(threadId, `/tasks/${encodeURIComponent(taskId)}/${action.kind}/`, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody(action)),
    });
  }

  /**
   * Stop the running delegation `delegationId` of the thread `threadId`, a task
   * or not. Never throws.
   */
  stop(threadId: string, delegationId: string): Promise<TaskControlResult> {
    return this.#post(threadId, `/delegations/${encodeURIComponent(delegationId)}/stop/`, {});
  }

  /** POST to `path` under the thread, with the element's headers beneath the request's own. */
  async #post(
    threadId: string,
    path: string,
    init: { readonly headers?: Record<string, string>; readonly body?: string },
  ): Promise<TaskControlResult> {
    const url = `${this.#url}${encodeURIComponent(threadId)}${path}`;
    try {
      const response = await whenReady(this.#headers(url), (headers) =>
        fetch(
          url,
          withCredentials(
            {
              ...init,
              method: "POST",
              headers: { ...headers, ...init.headers, Accept: "application/json" },
            },
            this.#credentials(),
          ),
        ),
      );
      if (response.ok) {
        return { ok: true };
      }
      return { ok: false, status: response.status, reason: await reasonOf(response) };
    } catch {
      return { ok: false, status: 0, reason: null };
    }
  }
}

/** The route's body, in the server's snake_case. */
function requestBody(action: TaskControlAction): Record<string, unknown> {
  if (action.kind === "steer") {
    return { message: action.message };
  }
  if (action.kind === "answer") {
    return { question_id: action.questionId, answer: action.answer };
  }
  return { force: action.force };
}

/** A refusal's `reason` code, or `null` for a body that is not the route's JSON. */
async function reasonOf(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { readonly reason?: unknown } | null;
    const reason = body?.reason;
    return typeof reason === "string" ? reason : null;
  } catch {
    return null;
  }
}
