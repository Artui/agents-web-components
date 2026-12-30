/** A run the test feeds: its Server-Sent Events over the real `HttpAgent`, and each POST beside it. */

import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";

/** One POST the chat made to a route other than the agent's. */
export interface Posted {
  readonly url: string;
  readonly init: RequestInit;
}

export interface LiveRun {
  readonly el: AgUiChat;
  /** The controls posted so far. */
  readonly posted: readonly Posted[];
  /** Stream these events, and wait for the chat to draw them. */
  readonly stream: (events: readonly unknown[]) => Promise<void>;
  /** Close the run's stream, as a dropped connection does. */
  readonly end: () => Promise<void>;
  /** Let pending work settle. */
  readonly settle: () => Promise<void>;
}

/** What a control's route answers, asked once per POST. */
export type Answer = () => Response | Promise<Response>;

/**
 * Mount a chat, start a run that stays open, and stream `events` into it.
 * `attributes` go on the element, and `prepare` is given it before the run, so
 * that the first round offers the tools it registers; `fetch` is replaced through `stub`.
 */
export async function liveRun(
  stub: (fetch: typeof globalThis.fetch) => void,
  settle: () => Promise<void>,
  events: readonly unknown[],
  answer: Answer,
  attributes: Readonly<Record<string, string>> = { "data-threads-url": "/agent/threads/" },
  prepare: (el: AgUiChat) => void = () => {},
): Promise<LiveRun> {
  const posted: Posted[] = [];
  const encoder = new TextEncoder();
  let feed: ReadableStreamDefaultController<Uint8Array> | null = null;
  const json = (body: unknown): Response =>
    new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  stub((async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method !== "POST") {
      return json({ threads: [], messages: [], runs: [] });
    }
    if (url === "/agent/") {
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          feed = controller;
          init.signal?.addEventListener("abort", () => {
            controller.error(new DOMException("The operation was aborted.", "AbortError"));
          });
        },
      });
      return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    }
    posted.push({ url, init });
    return answer();
  }) as typeof globalThis.fetch);
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  prepare(el);
  document.body.appendChild(el);
  void el.sendMessage("Research it.");
  await settle();
  const stream = async (more: readonly unknown[]): Promise<void> => {
    for (const event of more) {
      feed?.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    }
    await settle();
  };
  await stream(events);
  const end = async (): Promise<void> => {
    feed?.close();
    await settle();
  };
  return { el, posted, stream, end, settle };
}
