/**
 * An approval on offer in a chat with a thread watch and no run routes: what a list costs, and
 * what an answer the server no longer waits for does. The bodies are what
 * `scripts/record_stale_approval_fixture.py` recorded from a real mount, whose thread asks for a
 * second approval once the first is answered elsewhere. `lateDecline` is what django-ag-ui
 * 0.126.0 answered a decline sent that late; a later release may refuse one, as it does an approval.
 */

import type { Interrupt, Message } from "@ag-ui/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, MISSED_CALLS_EVENT, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore, ThreadMeta } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { MissedCallsDetail } from "../src/core/events/missed_calls_detail.js";
import resumed from "./fixtures/resumed_run.json";
import stale from "./fixtures/stale_approval.json";

const THREADS = "/agent/threads/";
const FIRST = stale.first.row.interrupts as Interrupt[];
const SECOND = stale.second.row.interrupts as Interrupt[];

type Row = Record<string, unknown>;
type Waits = (() => Promise<Interrupt[]>) | undefined;

/** A host's stores that do not say what a thread waits on. */
const SILENT_STORES: readonly [string, Waits][] = [
  ["cannot say what a thread waits on", undefined],
  ["names nothing", () => Promise.resolve([])],
];

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(async () => {
  document.body.innerHTML = "";
  await new Promise((resolve) => setTimeout(resolve, 0));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Long enough for the stubbed requests, the streams and the answer's frame-paced render. */
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function sse(body: string): Response {
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function events(...all: readonly Row[]): Response {
  return sse(all.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""));
}

/** The server's side of `t4`: its row, what it stores, and how it answers the next starts. */
class Server {
  rows: Row[] = [stale.first.row];
  messages: unknown[] = stale.first.detail.body.messages;
  loadStatus = 200;
  readonly starts: (() => Response | Promise<Response>)[] = [];
  readonly calls: { url: string; stream: boolean; body: Row }[] = [];
  #list: ReadableStreamDefaultController<Uint8Array> | undefined;
  #frames = 0;

  stand(at: { row: Row; detail: { body: { messages: unknown[] } } }): void {
    this.rows = [at.row];
    this.messages = at.detail.body.messages;
  }

  handle = async (url: string, init?: RequestInit): Promise<Response> => {
    const stream = new Headers(init?.headers).get("accept") === "text/event-stream";
    this.calls.push({ url, stream, body: JSON.parse(String(init?.body ?? "{}")) as Row });
    if (url === "/agent/") {
      return (this.starts.shift() as () => Response)();
    }
    if (url === THREADS && stream) {
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          this.#list = controller;
        },
      });
      return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    }
    if (url === THREADS) {
      return json(200, { threads: this.rows });
    }
    return url === `${THREADS}t4/`
      ? json(this.loadStatus, { messages: this.messages })
      : json(404, {});
  };

  /** The stream hands on the list as it stands. */
  async list(): Promise<void> {
    this.#frames += 1;
    const frame = `id: "e${this.#frames}"\ndata: ${JSON.stringify({ threads: this.rows })}\n\n`;
    this.#list?.enqueue(new TextEncoder().encode(frame));
    await settle();
  }

  /** The `GET threads/` sent so far, the stream aside. */
  get listReads(): number {
    return this.calls.filter(({ url, stream }) => url === THREADS && !stream).length;
  }

  /** The loads of `t4` sent so far. */
  get loads(): number {
    return this.calls.filter(({ url }) => url === `${THREADS}t4/`).length;
  }

  get posts(): Row[] {
    return this.calls.filter(({ url }) => url === "/agent/").map(({ body }) => body);
  }
}

function mount(attrs: Record<string, string>, store?: ClientConversationStore) {
  const server = new Server();
  vi.stubGlobal("fetch", server.handle);
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const missed: string[] = [];
  el.addEventListener(MISSED_CALLS_EVENT, (event) => {
    missed.push(...(event as CustomEvent<MissedCallsDetail>).detail.tools.map(({ name }) => name));
  });
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-thread-status", "stream");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  if (store !== undefined) {
    el.conversationStore = store;
  }
  document.body.appendChild(el);
  return { el, server, missed };
}

/** The chat's own store over the server's list, opened on the thread that waits. */
async function opened(attrs: Record<string, string> = {}) {
  const chat = mount({ "data-threads-url": THREADS, ...attrs });
  await chat.el.switchThread("t4");
  await settle();
  expect(approve(chat.el, "delete_invoice")).not.toBeNull();
  return chat;
}

/** A host's own store, whose `waitingInterrupts` is `waits`, on a chat whose own run asked. */
async function hosted(waits?: () => Promise<Interrupt[]>) {
  let listen: ((threads: readonly ThreadMeta[]) => void) | undefined;
  let load: () => Promise<Message[]> = () => Promise.resolve([]);
  let loaded = 0;
  const chat = mount(
    {},
    {
      threadId: () => "t4",
      loadMessages: () => {
        loaded += 1;
        return load();
      },
      saveMessages: () => {},
      loadCheckpoint: () => null,
      saveCheckpoint: () => {},
      clear: () => {},
      listThreads: () => Promise.resolve([]),
      setActiveThread: () => {},
      renameThread: () => {},
      watchThreads: (listener) => {
        listen = listener;
        return () => {};
      },
      ...(waits === undefined ? {} : { waitingInterrupts: waits }),
    },
  );
  await settle();
  chat.server.starts.push(() => sse(resumed.parkedRun));
  // What the send, which lasts as long as its run, was rejected with.
  const failed = chat.el.sendMessage("Please delete invoice 7").then(
    () => null,
    (error: unknown) => error,
  );
  await settle();
  expect(approve(chat.el, "delete_invoice")).not.toBeNull();
  return {
    ...chat,
    failed,
    loads: (): number => loaded,
    /** From now on the store loads the thread as it stood at `at`. */
    stand: (at: { detail: { body: { messages: unknown[] } } }): void => {
      load = () => Promise.resolve(structuredClone(at.detail.body.messages) as Message[]);
    },
    fail: (): void => {
      load = () => Promise.reject(new Error("offline"));
    },
    list: async (row: Partial<ThreadMeta>): Promise<void> => {
      listen?.([{ threadId: "t4", title: "", preview: "", updatedAt: 5, ...row }]);
      await settle();
    },
  };
}

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function approve(el: AgUiChat, tool: string): HTMLButtonElement | null {
  return shadow(el).querySelector(`[data-tool-name="${tool}"] .approval-btn--approve`);
}

function decline(el: AgUiChat, tool: string): HTMLButtonElement | null {
  return shadow(el).querySelector(
    `[data-tool-name="${tool}"] .approval-btn:not(.approval-btn--approve)`,
  );
}

function card(el: AgUiChat, tool: string): string | null | undefined {
  return shadow(el)
    .querySelector(`.tool-call[data-tool-name="${tool}"]`)
    ?.getAttribute("data-status");
}

function text(el: AgUiChat): string {
  return shadow(el).querySelector(".messages")?.textContent ?? "";
}

function retry(el: AgUiChat): Element | null {
  return shadow(el).querySelector(".message--failed + .message-actions .message-action--retry");
}

const refusal = (): Response => json(stale.refused.status, stale.refused.body);

describe("a thread list, while the chat offers an approval with no run routes", () => {
  it("is not read again when it still names that approval", async () => {
    const { el, server } = await opened();
    const before = server.listReads;
    await server.list();
    server.rows = [stale.first.row, { ...stale.first.row, thread_id: "t9", status: "idle" }];
    await server.list();

    expect(server.listReads).toBe(before);
    expect(approve(el, "delete_invoice")).not.toBeNull();
  });

  it("takes the approval away for the one it names instead", async () => {
    const { el, server } = await opened();
    server.stand(stale.second);
    await server.list();

    expect(approve(el, "delete_invoice")).toBeNull();
    expect(card(el, "delete_invoice")).toBe("done");
    expect(approve(el, "send_receipt")).not.toBeNull();
  });

  it("does not take it away when it is older than the offer, as the store then says", async () => {
    const { el, server } = await opened();
    const button = approve(el, "delete_invoice");
    const loads = server.loads;
    const now = server.rows;
    server.rows = [stale.second.row];
    const listed = server.list();
    server.rows = now;
    await listed;

    expect(approve(el, "delete_invoice")).toBe(button);
    expect(server.loads).toBe(loads);
  });

  it.each(SILENT_STORES)(
    "keeps it for a late list naming an earlier one, when a host's store %s",
    async (_, waits) => {
      const chat = await hosted(waits);
      const button = approve(chat.el, "delete_invoice");
      chat.stand(stale.first);
      const earlier: Interrupt = { id: "int-earlier", reason: "tool_call" };
      await chat.list({ status: "waiting", interrupts: [earlier] });

      expect(approve(chat.el, "delete_invoice")).toBe(button);
    },
  );

  it.each(SILENT_STORES)(
    "keeps the run's next approval for a list from before the first answer, when the store %s",
    async (_, waits) => {
      const chat = await hosted(waits);
      chat.stand(stale.second);
      chat.server.starts.push(() =>
        events(
          { type: "RUN_STARTED", threadId: "t4", runId: "r8" },
          { type: "TOOL_CALL_RESULT", messageId: "m1", toolCallId: "call-2", content: "deleted" },
          { type: "TOOL_CALL_START", toolCallName: "send_receipt", toolCallId: "call-3" },
          { type: "TOOL_CALL_END", toolCallId: "call-3" },
          {
            type: "RUN_FINISHED",
            threadId: "t4",
            runId: "r8",
            outcome: { type: "interrupt", interrupts: SECOND },
          },
        ),
      );
      approve(chat.el, "delete_invoice")?.click();
      await settle();
      const button = approve(chat.el, "send_receipt");
      expect(button).not.toBeNull();
      await chat.list({ status: "waiting", interrupts: FIRST });

      expect(approve(chat.el, "send_receipt")).toBe(button);
    },
  );
});

describe("an answer to an approval the server no longer waits for, with no run routes", () => {
  it.each(SILENT_STORES)(
    "approves nothing else, and takes the card away, when the store %s",
    async (_, waits) => {
      const chat = await hosted(waits);
      chat.stand(stale.second);
      await chat.list({ status: "waiting" });
      chat.server.starts.push(refusal);
      approve(chat.el, "delete_invoice")?.click();
      await settle();

      expect(chat.server.posts.slice(1).map((body) => body["resume"])).toEqual([stale.resumeSent]);
      expect(stale.afterRefusal.row).toEqual(stale.second.row);
      expect(shadow(chat.el).querySelector(".approval")).toBeNull();
      expect(card(chat.el, "delete_invoice")).toBe("done");
      expect(chat.missed).toEqual(["delete_invoice"]);
      expect(chat.el.running).toBe(false);
    },
  );

  it("keeps what the server said on screen, without the Retry that would send the turn again", async () => {
    const chat = await hosted();
    chat.stand(stale.second);
    chat.server.starts.push(refusal);
    approve(chat.el, "delete_invoice")?.click();
    await settle();

    expect(text(chat.el).split(stale.refused.body.error)).toHaveLength(2);
    expect(
      shadow(chat.el).querySelector(".message--failed + .message-actions .message-action--copy"),
    ).not.toBeNull();
    expect(retry(chat.el)).toBeNull();
  });

  it("leaves no empty action row where Retry was the only action", async () => {
    const chat = await hosted();
    chat.el.setAttribute("data-message-actions", "retry");
    chat.stand(stale.second);
    chat.server.starts.push(refusal);
    approve(chat.el, "delete_invoice")?.click();
    await settle();

    expect(shadow(chat.el).querySelector(".message--failed")).not.toBeNull();
    expect(shadow(chat.el).querySelector(".message--failed + .message-actions")).toBeNull();
  });

  it("offers the approval the thread waits on now", async () => {
    const { el, server } = await opened();
    server.stand(stale.second);
    server.starts.push(refusal);
    approve(el, "delete_invoice")?.click();
    await settle();

    expect(approve(el, "delete_invoice")).toBeNull();
    expect(approve(el, "send_receipt")).not.toBeNull();
    expect(server.posts).toHaveLength(1);
  });

  it("draws the run that took the other answer once a list says it is over", async () => {
    const chat = await hosted();
    chat.stand(resumed.running);
    const { status, body } = resumed.answeredWhileRunning;
    chat.server.starts.push(() => json(status, body));
    approve(chat.el, "delete_invoice")?.click();
    await settle();
    expect(shadow(chat.el).querySelector(".approval")).toBeNull();
    chat.stand(resumed.after);
    await chat.list({ status: "idle" });

    expect(text(chat.el)).toContain("the receipt is sent.");
  });

  it("keeps what the server said when a later list says the thread is idle", async () => {
    const chat = await hosted();
    chat.stand(stale.second);
    chat.server.starts.push(refusal);
    approve(chat.el, "delete_invoice")?.click();
    await settle();
    const loads = chat.loads();
    await chat.list({ status: "idle" });

    expect(chat.loads()).toBe(loads);
    expect(text(chat.el)).toContain(stale.refused.body.error);
  });

  it("changes nothing when the thread cannot be loaded", async () => {
    const chat = await hosted();
    chat.fail();
    chat.server.starts.push(refusal);
    approve(chat.el, "delete_invoice")?.click();
    await settle();

    expect(text(chat.el)).toContain(stale.refused.body.error);
    expect(card(chat.el, "delete_invoice")).toBe("interrupted");
    expect(retry(chat.el)).not.toBeNull();
  });

  // A 400 is the server leaving parked calls open, so the approval still waits.
  it.each([400, 500])("leaves the thread as drawn, with Retry, after a %i", async (status) => {
    const chat = await hosted();
    chat.stand(stale.second);
    const loads = chat.loads();
    chat.server.starts.push(() => json(status, {}));
    approve(chat.el, "delete_invoice")?.click();
    await settle();

    expect(chat.loads()).toBe(loads);
    expect(card(chat.el, "delete_invoice")).toBe("interrupted");
    expect(retry(chat.el)).not.toBeNull();
  });

  it("keeps Retry when what is refused is the turn sent again, and not an answer", async () => {
    const chat = await hosted();
    chat.stand(stale.second);
    const loads = chat.loads();
    chat.server.starts.push(() => json(400, {}), refusal);
    approve(chat.el, "delete_invoice")?.click();
    await settle();
    (retry(chat.el) as HTMLButtonElement).click();
    await settle();

    expect(chat.server.posts).toHaveLength(3);
    expect(chat.loads()).toBe(loads);
    expect(retry(chat.el)).not.toBeNull();
  });

  it("keeps the Retry of a later round when the approval named no call", async () => {
    const chat = mount({});
    chat.el.registerTool({
      name: "pick_colour",
      description: "Let the person pick a colour.",
      parameters: { type: "object", properties: {} },
      handler: () => "blue",
    });
    const interrupt: Interrupt = { id: "int-x", reason: "tool_call", message: "Go on?" };
    const call = { toolCallId: "call-9" };
    chat.server.starts.push(
      () =>
        events(
          { type: "RUN_STARTED", threadId: "t4", runId: "r1" },
          {
            type: "RUN_FINISHED",
            threadId: "t4",
            runId: "r1",
            outcome: { type: "interrupt", interrupts: [interrupt] },
          },
        ),
      () =>
        events(
          { type: "RUN_STARTED", threadId: "t4", runId: "r2" },
          { type: "TOOL_CALL_START", toolCallName: "pick_colour", ...call },
          { type: "TOOL_CALL_END", ...call },
          { type: "RUN_FINISHED", threadId: "t4", runId: "r2" },
        ),
      refusal,
    );
    void chat.el.sendMessage("Go");
    await settle();
    shadow(chat.el).querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await settle();

    expect(chat.server.posts).toHaveLength(3);
    expect(retry(chat.el)).not.toBeNull();
  });

  it("is told from a later request refused once the answer was taken", async () => {
    const chat = await hosted();
    chat.stand(stale.second);
    chat.el.registerTool({
      name: "pick_colour",
      description: "Let the person pick a colour.",
      parameters: { type: "object", properties: {} },
      handler: () => "blue",
    });
    const call = { toolCallId: "call-9" };
    chat.server.starts.push(
      () =>
        events(
          { type: "RUN_STARTED", threadId: "t4", runId: "r8" },
          { type: "TOOL_CALL_RESULT", messageId: "m1", toolCallId: "call-2", content: "deleted" },
          { type: "TOOL_CALL_START", toolCallName: "pick_colour", ...call },
          { type: "TOOL_CALL_END", ...call },
          { type: "RUN_FINISHED", threadId: "t4", runId: "r8" },
        ),
      refusal,
    );
    approve(chat.el, "delete_invoice")?.click();
    await settle();

    expect(chat.server.posts).toHaveLength(3);
    expect(card(chat.el, "pick_colour")).toBe("done");
    expect(retry(chat.el)).not.toBeNull();
  });

  it("leaves a message typed meanwhile to go out first", async () => {
    const chat = await hosted();
    chat.stand(stale.second);
    let refuse!: () => void;
    chat.server.starts.push(
      () =>
        new Promise((resolve) => {
          refuse = () => resolve(refusal());
        }),
      () =>
        events(
          { type: "RUN_STARTED", threadId: "t4", runId: "r9" },
          { type: "TEXT_MESSAGE_START", messageId: "m9", role: "assistant" },
          { type: "TEXT_MESSAGE_CONTENT", messageId: "m9", delta: "the next answer" },
          { type: "TEXT_MESSAGE_END", messageId: "m9" },
          { type: "RUN_FINISHED", threadId: "t4", runId: "r9" },
        ),
    );
    approve(chat.el, "delete_invoice")?.click();
    await settle();
    const input = shadow(chat.el).querySelector("textarea") as HTMLTextAreaElement;
    input.value = "and now this";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    const loads = chat.loads();
    refuse();
    await settle();

    expect(chat.server.posts).toHaveLength(3);
    expect(text(chat.el)).toContain("the next answer");
    expect(chat.loads()).toBe(loads);
  });

  it("draws nothing in a conversation started meanwhile", async () => {
    const { el, server } = await opened();
    server.stand(stale.second);
    let refuse!: () => void;
    server.starts.push(
      () =>
        new Promise((resolve) => {
          refuse = () => resolve(refusal());
        }),
    );
    approve(el, "delete_invoice")?.click();
    await settle();
    el.newChat();
    refuse();
    await settle();

    expect(text(el)).not.toContain("invoice");
  });

  it("draws nothing over a chat a listener starts as the refused run finishes", async () => {
    const chat = await hosted();
    chat.stand(stale.second);
    chat.el.addEventListener(RUN_FINISHED_EVENT, () => chat.el.newChat(), { once: true });
    chat.server.starts.push(refusal);
    const loads = chat.loads();
    approve(chat.el, "delete_invoice")?.click();
    await settle();

    expect(await chat.failed).toBeNull();
    expect(chat.loads()).toBe(loads);
    expect(text(chat.el)).not.toContain("invoice");
  });

  it("is left to the run routes where there are some", async () => {
    const { el, server } = await opened({ "data-detach-runs": "" });
    const before = server.loads;
    server.stand(stale.second);
    server.starts.push(refusal);
    approve(el, "delete_invoice")?.click();
    await settle();

    expect(server.loads).toBe(before);
  });
});

describe("a decline of an approval the server no longer waits for, with no run routes", () => {
  it("approves nothing where the server takes it, as django-ag-ui 0.126.0 does", async () => {
    const chat = await hosted();
    chat.stand(stale.second);
    const { status, stream } = stale.lateDecline.answer;
    expect(status).toBe(200);
    chat.server.starts.push(() => sse(stream));
    decline(chat.el, "delete_invoice")?.click();
    await settle();

    expect(chat.server.posts.slice(1).map((body) => body["resume"])).toEqual([
      stale.lateDecline.resumeSent,
    ]);
    // The old card stays as the record of the answer, with nothing left to press.
    expect(approve(chat.el, "delete_invoice")?.disabled).toBe(true);
    expect(decline(chat.el, "delete_invoice")?.disabled).toBe(true);
    expect(card(chat.el, "delete_invoice")).toBe("declined");
  });

  // The answer recorded for a late approval. One to a decline has the same status, which is all the chat reads.
  it.each(SILENT_STORES)(
    "takes the old card away where the server refuses it, when the store %s",
    async (_, waits) => {
      const chat = await hosted(waits);
      chat.stand(stale.second);
      chat.server.starts.push(refusal);
      decline(chat.el, "delete_invoice")?.click();
      await settle();

      expect(chat.server.posts.slice(1).map((body) => body["resume"])).toEqual([
        stale.lateDecline.resumeSent,
      ]);
      expect(shadow(chat.el).querySelector(".approval")).toBeNull();
      expect(card(chat.el, "delete_invoice")).toBe("done");
      expect(retry(chat.el)).toBeNull();
    },
  );
});
