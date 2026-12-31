/** A server that answers each run request with the events a test scripted for it, over the real `HttpAgent`. */

import type { RunAgentInput } from "@ag-ui/core";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";

/** One run request the chat made. */
export interface Asked {
  readonly url: string;
  readonly input: RunAgentInput;
}

export interface ScriptedRounds {
  readonly el: AgUiChat;
  /** Every run request so far, in order. */
  readonly asked: readonly Asked[];
}

/**
 * The events of round `at`, counted from 0, between its `RUN_STARTED` and `RUN_FINISHED`, or the
 * response that takes the place of its stream.
 */
export type Round = (at: number, input: RunAgentInput) => readonly unknown[] | Response;

/** As a round's last event: the stream closes there, with nothing to say that the run ended. */
export const DROPPED = { type: "DROPPED" };

/** As a round's last event: the stream stays open there, and nothing more comes. */
export const SILENT = { type: "SILENT" };

/** As a round's only event: the stream stays open, and not even that the run started is heard. */
export const UNANSWERED = { type: "UNANSWERED" };

/** The server's answer when it fails before the run starts. */
export const refused = (): Response => new Response("Server Error", { status: 500 });

/** A call of `name` with no arguments, under `id`. */
export function pageCall(id: string, name = "fill_field"): readonly unknown[] {
  return [
    { type: "TOOL_CALL_START", toolCallId: id, toolCallName: name },
    { type: "TOOL_CALL_ARGS", toolCallId: id, delta: "{}" },
    { type: "TOOL_CALL_END", toolCallId: id },
  ];
}

/** The answer `text`, whole. */
export function says(text: string): readonly unknown[] {
  return [
    { type: "TEXT_MESSAGE_START", messageId: `said-${text}`, role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: `said-${text}`, delta: text },
    { type: "TEXT_MESSAGE_END", messageId: `said-${text}` },
  ];
}

/**
 * Mount a chat whose `fetch`, replaced through `stub`, plays `round`. A last event of
 * type `RUN_FINISHED` or `RUN_ERROR` in the script stands in place of the plain one. Every other
 * request gets an empty list. `prepare` is given the element before it connects.
 */
export function scriptedRounds(
  stub: (fetch: typeof globalThis.fetch) => void,
  round: Round,
  attributes: Readonly<Record<string, string>> = {},
  prepare: (el: AgUiChat) => void = () => {},
): ScriptedRounds {
  const asked: Asked[] = [];
  stub((async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method !== "POST") {
      return new Response(JSON.stringify({ threads: [], messages: [], runs: [] }), {
        headers: { "Content-Type": "application/json" },
      });
    }
    const body = JSON.parse(String(init.body)) as RunAgentInput;
    const run = { threadId: body.threadId, runId: body.runId };
    const events = round(asked.length, body);
    asked.push({ url, input: body });
    if (events instanceof Response) {
      return events;
    }
    const last = events.at(-1);
    const open = last === SILENT || last === UNANSWERED;
    const cut = last === DROPPED || open;
    const { type } = (last ?? {}) as { readonly type?: string };
    const ended = cut || type === "RUN_FINISHED" || type === "RUN_ERROR";
    const sent = [
      ...(cut ? events.slice(0, -1) : events),
      ...(ended ? [] : [{ type: "RUN_FINISHED" }]),
    ];
    const started = last === UNANSWERED ? [] : [{ type: "RUN_STARTED" }, ...sent];
    const stream = started.map((event) => {
      const { type } = event as { readonly type: string };
      const named = type === "RUN_STARTED" || type === "RUN_FINISHED" ? run : {};
      return `data: ${JSON.stringify({ ...(event as object), ...named })}\n\n`;
    });
    const unended = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(stream.join("")));
        init.signal?.addEventListener("abort", () => {
          controller.error(new DOMException("aborted", "AbortError"));
        });
      },
    });
    return new Response(open ? unended : stream.join(""), {
      headers: { "Content-Type": "text/event-stream" },
    });
  }) as typeof globalThis.fetch);
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  prepare(el);
  document.body.appendChild(el);
  return { el, asked };
}
