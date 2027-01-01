/** A server that keeps the threads of a form filled to the round limit, out of `round_limit.json`. */

import type { RunAgentInput } from "@ag-ui/core";
import { vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { SessionStorageStore } from "../../src/core/conversation_store.js";
import recorded from "../fixtures/round_limit.json";
import { settle } from "./filling_chat.js";

export const THREAD: string = recorded.threadId;
const THREADS = "/agent/threads/";

export interface Answer {
  readonly status: number;
  readonly body: unknown;
}

interface Stand {
  readonly row: object;
  readonly page: Answer;
  readonly detail: Answer;
}

/** One `PATCH` of a thread. */
export interface Told {
  readonly url: string;
  readonly headers: Headers;
  readonly body: unknown;
  readonly signal: AbortSignal | null | undefined;
}

export class RoundLimitServer {
  /** How the thread stands, or `null` while the server has none. */
  stands: Stand | null = null;
  readonly asked: RunAgentInput[] = [];
  readonly told: Told[] = [];
  /** The url of each `GET`. */
  readonly read: string[] = [];
  /** What a `PATCH` is answered; a test replaces it. */
  tell: () => Promise<Answer> = () => Promise.resolve(recorded.answer);
  /** What the run requests after the limit are answered, in order, before the recorded run is. */
  readonly after: (() => Response)[] = [];
  /** The stream of each round up to the limit. */
  rounds: readonly string[] = recorded.rounds;

  constructor() {
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      this.#answer(String(input), init ?? {}),
    );
  }

  /** The results each run request carried, as `call: content`. */
  results(at: number): string[] {
    return (this.asked[at]?.messages ?? []).flatMap((message) =>
      message.role === "tool" ? [`${message.toolCallId}: ${String(message.content)}`] : [],
    );
  }

  async #answer(url: string, init: RequestInit): Promise<Response> {
    if (init.method === "PATCH") {
      const body: unknown = JSON.parse(String(init.body));
      const { signal } = init;
      this.told.push({ url, headers: new Headers(init.headers), body, signal });
      const answer = await this.tell();
      if (answer.status === 200) {
        this.stands = recorded.after;
      }
      return json(answer);
    }
    if (init.method === "POST") {
      return url === "/agent/" ? this.#run(String(init.body)) : new Response(null, { status: 204 });
    }
    this.read.push(url);
    if (url === THREADS) {
      return json({
        status: 200,
        body: { threads: this.stands === null ? [] : [this.stands.row] },
      });
    }
    if (this.stands === null || !url.startsWith(`${THREADS}${THREAD}/`)) {
      return json({ status: 404, body: { error: "not found" } });
    }
    return json(url.includes("/events/") ? this.stands.page : this.stands.detail);
  }

  #run(body: string): Response {
    this.asked.push(JSON.parse(body) as RunAgentInput);
    const round = this.stands === recorded.after ? undefined : this.rounds[this.asked.length - 1];
    const other = round === undefined ? this.after.shift() : undefined;
    if (other !== undefined) {
      return other();
    }
    this.stands = round === undefined ? recorded.done : recorded.before;
    return stream(round ?? recorded.continued);
  }
}

export function stream(events: string): Response {
  return new Response(events, { headers: { "Content-Type": "text/event-stream" } });
}

function json({ status, body }: Answer): Response {
  return Response.json(body, { status });
}

/** A page whose `fill_field` needs a yes for the last field, over the server's threads. */
export async function openPage(
  attributes: Readonly<Record<string, string>> = {},
  prepare: (el: AgUiChat) => void = () => {},
): Promise<{ readonly el: AgUiChat; readonly filled: string[] }> {
  const filled: string[] = [];
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const given = { endpoint: "/agent/", placement: "embedded", "data-max-tool-rounds": "3" };
  for (const [name, value] of Object.entries({
    ...given,
    "data-threads-url": THREADS,
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  el.confirmPredicate = (_, args) => args["field"] === "featured";
  el.registerTool({
    name: "fill_field",
    description: "Fill a field",
    parameters: { type: "object" },
    handler: ({ field }) => {
      filled.push(String(field));
      return "filled";
    },
  });
  prepare(el);
  document.body.append(el);
  await settle();
  return { el, filled };
}

/** A tab that has nothing of the conversation but its id, as another browser's link to it has. */
export function freshTab(): void {
  document.body.replaceChildren();
  sessionStorage.clear();
  localStorage.clear();
  new SessionStorageStore("/agent/").setActiveThread(THREAD);
}

/** Fill the form to the limit, and decline its last field. */
export async function toTheLimit(el: AgUiChat): Promise<void> {
  const decline = await toTheLastField(el);
  decline.click();
  await settle();
}

/** Fill all fields but the last, and give the button that declines it. */
export async function toTheLastField(el: AgUiChat): Promise<HTMLButtonElement> {
  void el.sendMessage("Fill the form.");
  return vi.waitFor(() => {
    const decline = el.shadowRoot?.querySelector<HTMLButtonElement>(".confirm-btn--cancel");
    if (!decline) {
      throw new Error("expected the last field to ask");
    }
    return decline;
  });
}
