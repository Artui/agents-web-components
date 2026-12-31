import type { AbstractAgent } from "@ag-ui/client";
import type { Message } from "@ag-ui/core";
import { DetachedHttpAgent } from "./detached_http_agent.js";
import { DisconnectedStreamError } from "./disconnected_stream_error.js";
import { normalizeLineEndings } from "./normalize_line_endings.js";
import { UnreachableServerError } from "./unreachable_server_error.js";
import {
  isSafeMethod,
  retryUnauthorized,
  warnOnCrossOriginCredentials,
  withCredentials,
} from "./utils.js";
import { watchStall } from "./watch_stall.js";
import type { MaybeAsync } from "./when_ready.js";

/** Config for {@link createHttpAgent}. */
export interface HttpAgentOptions {
  endpoint: string;
  headers?: Record<string, string>;
  /**
   * Cookie policy for the run request, as `fetch`'s own `credentials` mode.
   * Unset leaves the browser default (`same-origin`), which sends no cookies
   * to an agent endpoint on a different origin or subdomain. A
   * cookie-authenticated cross-origin deployment needs `"include"` here plus a
   * server answering with `Access-Control-Allow-Credentials: true` and a
   * concrete origin.
   */
  credentials?: RequestCredentials;
  /**
   * Live header source, re-read on every request, overlaid on `headers`.
   * `HttpAgent` bakes static `headers` in at construction and the element
   * caches the agent for the whole conversation, so rotating credentials (CSRF,
   * short-lived JWT) must come through here. A Promise is awaited before the
   * request goes, and its rejection fails the request with that error.
   */
  getHeaders?: () => MaybeAsync<Record<string, string>>;
  /**
   * Read per request: whether a read (`GET`, such as the run log a reattach
   * replays) refused with `401` goes once more, after awaiting
   * {@link getHeaders} again. The run `POST` is {@link retryUnauthorizedRun}'s. Off when unset.
   */
  retryUnauthorized?: () => boolean;
  /**
   * Read per request: whether the run `POST`, a queued start's included, refused
   * with `401` goes once more with the same body, after awaiting
   * {@link getHeaders} again. Only for a server that refuses with `401` before
   * it starts anything. Off when unset.
   */
  retryUnauthorizedRun?: () => boolean;
  /** Stable conversation id, so the agent's runs share a thread. */
  threadId?: string;
  /** Rehydrated history to seed the agent with (durable conversation). */
  initialMessages?: readonly Message[];
  /**
   * AG-UI shared state to seed the agent with. `@ag-ui/client` sends it as
   * `RunAgentInput.state` on every run and replaces it in place when the
   * server streams `STATE_SNAPSHOT` / `STATE_DELTA`.
   */
  initialState?: Readonly<Record<string, unknown>>;
  /**
   * Origins, besides the document's own, this agent may carry the host's
   * credentials to.
   *
   * Running the agent on another subdomain is a normal deployment and stays
   * supported, so a cross-origin endpoint is not refused — it is *announced*,
   * once per origin, on the console. Listing an origin here says the
   * destination was chosen deliberately and silences the notice for it.
   *
   * Entries are compared as serialized origins (`https://agent.example.com`,
   * scheme and port included), which is what `URL.origin` produces.
   */
  trustedOrigins?: readonly string[];
  /**
   * The thread's run log, django-ag-ui's `threads/<id>/events/`, which the
   * agent's `connectAgent()` replays a run in flight from. Set by the element
   * whenever `data-threads-url` is, and reached only under `data-detach-runs`;
   * without it the agent cannot reattach, and the thread is restored from its store alone.
   */
  eventsUrl?: string;
  /**
   * Live source of {@link eventsUrl}, re-read on every reattach and every
   * queued start, and preferred to it when both are given: the element passes
   * it so a `data-threads-url` set after the agent was built is where the next
   * replay goes.
   */
  getEventsUrl?: () => string | undefined;
  /**
   * Read when each event stream's response arrives: how many milliseconds it
   * may go without an event (heartbeat comments do not count) before it fails
   * with the code `stalled`. Unset, or `undefined`, watches nothing.
   */
  stallMs?: () => number | undefined;
}

/**
 * Build an AG-UI `HttpAgent` pointed at `endpoint`: a {@link DetachedHttpAgent},
 * which can also reattach to a run on its thread when given `eventsUrl`.
 *
 * The default agent factory for `<ag-ui-chat>`; tests and advanced hosts
 * override the element's `agentFactory` to inject a different
 * {@link AbstractAgent}.
 */
export function createHttpAgent(options: HttpAgentOptions): AbstractAgent {
  const staticHeaders = options.headers ?? {};
  const warned = new Set<string>();
  return new DetachedHttpAgent({
    url: options.endpoint,
    headers: staticHeaders,
    initialState: { ...(options.initialState ?? {}) },
    // HttpAgent invokes its configured fetch as a method (`this.fetch(...)`),
    // rebinding the global `fetch` to the agent instance — "Illegal invocation"
    // in browsers. The wrapper keeps `fetch` a free call, and is also where the
    // per-request `getHeaders()` overlay and the cookie policy go, the agent's
    // own config having no seam for either.
    fetch: (url, init) =>
      retryUnauthorized(
        options.getHeaders?.(),
        () => options.getHeaders?.(),
        (fresh) => {
          // Only the names the *host* supplied. `HttpAgent` adds `Content-Type` and
          // `Accept` to every request and neither is a credential, so reporting the
          // outgoing header set wholesale would cry wolf on every plain request.
          const credentialNames = [
            ...new Set([...Object.keys(staticHeaders), ...Object.keys(fresh ?? {})]),
          ].sort();
          warnOnCrossOriginCredentials(url, credentialNames, options.trustedOrigins ?? [], warned);
          if (fresh === undefined) {
            return fetch(url, withCredentials(init, options.credentials)).catch(noAnswer);
          }
          const headers = new Headers(init?.headers);
          for (const [name, value] of Object.entries(fresh)) {
            headers.set(name, value);
          }
          return fetch(url, withCredentials({ ...init, headers }, options.credentials)).catch(
            noAnswer,
          );
        },
        // The one write this fetch ever makes is the run `POST`.
        (isSafeMethod(init) ? options.retryUnauthorized : options.retryUnauthorizedRun)?.() ===
          true,
      ).then((response) => asEventStream(response, options.stallMs?.(), init?.signal)),
    // Spread conditionally: under `exactOptionalPropertyTypes` an explicit
    // `undefined` is not assignable to an optional field.
    ...(options.threadId !== undefined ? { threadId: options.threadId } : {}),
    ...(options.getEventsUrl !== undefined
      ? { eventsUrl: options.getEventsUrl }
      : options.eventsUrl !== undefined
        ? { eventsUrl: options.eventsUrl }
        : {}),
    ...(options.initialMessages !== undefined
      ? { initialMessages: [...options.initialMessages] }
      : {}),
  });
}

/** A `fetch` that rejects with a `TypeError` got no answer, unlike one a header source failed. */
function noAnswer(error: unknown): never {
  throw error instanceof TypeError
    ? new UnreachableServerError(error.message, { cause: error })
    : error;
}

/**
 * An SSE answer with its line endings made LF, and watched for `stallMs` of
 * silence when that is set: `@ag-ui/client` (1.0.5) splits events on LF LF
 * alone, so a CRLF stream reaches it as one unparseable event.
 */
function asEventStream(
  response: Response,
  stallMs: number | undefined,
  signal: AbortSignal | null | undefined,
): Response {
  const type = response.headers.get("Content-Type") ?? "";
  if (!type.startsWith("text/event-stream") || response.body === null) {
    return response;
  }
  const body = markDisconnect(response.body).pipeThrough(normalizeLineEndings());
  return new Response(stallMs === undefined ? body : watchStall(body, stallMs, signal), response);
}

/**
 * `body`, whose read rejecting with a `TypeError` is a connection lost midway. An abort rejects
 * with an `AbortError`, which is passed on as it is.
 */
function markDisconnect(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (error) {
        controller.error(
          error instanceof TypeError
            ? new DisconnectedStreamError(error.message, { cause: error })
            : error,
        );
        return;
      }
      if (chunk.done) {
        controller.close();
      } else {
        controller.enqueue(chunk.value);
      }
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

/** Signature of the agent factory the element calls to build its agent. */
export type AgentFactory = (options: HttpAgentOptions) => AbstractAgent;
