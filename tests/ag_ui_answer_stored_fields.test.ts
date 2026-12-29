import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import type { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { defineAnswer } from "../src/answer/define_answer.js";
import type { AnswerEventDetail } from "../src/answer/types.js";
import {
  ANSWER_DONE_EVENT,
  ANSWER_ERROR_EVENT,
  ANSWER_LOADED_EVENT,
  ANSWER_REGENERATED_EVENT,
  ANSWER_STOPPED_EVENT,
  ANSWER_STREAMING_EVENT,
  ANSWER_TAG,
} from "../src/constants.js";
import type { FooterMessage } from "../src/core/footer_message.js";
import recorded from "./fixtures/answers.json";

interface Recorded {
  readonly status: number;
  readonly content_type: string;
  readonly body: string;
}

const STORED_EVENT = "ag-ui-answer-stored";
const GET = "GET /answers/answers/explain-event/?subject=42";
const POST = "POST /answers/answers/explain-event/";
const EVENTS = "GET /answers/answers/explain-event/events/?subject=42&after=0";
const DONE = JSON.parse(recorded.getDone.body);
const SHARED = JSON.parse(recorded.sharedGetDone.body);

function reply(captured: Recorded): Response {
  return new Response(captured.body, {
    status: captured.status,
    headers: { "Content-Type": captured.content_type },
  });
}

/** A recorded JSON body with its keys changed, `undefined` dropping one. */
function edited(captured: Recorded, keys: Record<string, unknown>): Recorded {
  return { ...captured, body: JSON.stringify({ ...JSON.parse(captured.body), ...keys }) };
}

/** A recorded run's stream, left open after RUN_FINISHED until the test ends it or its request is aborted. */
interface Held {
  readonly response: Response;
  readonly cancel: Mock;
  push(text: string): void;
  close(): void;
  fail(): void;
}

function held(captured: Recorded, signal: AbortSignal): Held {
  const encoder = new TextEncoder();
  let source: ReadableStreamDefaultController<Uint8Array> | undefined;
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      source = controller;
      controller.enqueue(encoder.encode(captured.body));
      // As fetch does to the body of an aborted request.
      signal.addEventListener("abort", () => controller.error(signal.reason));
    },
    cancel,
  });
  return {
    cancel,
    response: new Response(body, { headers: { "Content-Type": captured.content_type } }),
    push: (text) => source?.enqueue(encoder.encode(text)),
    close: () => source?.close(),
    fail: () => source?.error(new TypeError("network error")),
  };
}

type Answer = Response | Promise<Response>;

/** What the page asked for, as `METHOD url`, and each request's init. */
let asked: string[];
let inits: RequestInit[];
let events: { readonly type: string; readonly detail: AnswerEventDetail }[];

/** Answer request `n` (from 0) with `replies[n]`; one more request than that is a 404. */
function serve(...replies: ((init: RequestInit) => Answer)[]): void {
  asked = [];
  inits = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(`${String(init.method)} ${url}`);
    inits.push(init);
    return replies[asked.length - 1]?.(init) ?? reply(recorded.get404);
  });
}

function mount(attributes: Record<string, string> = {}): AgUiAnswer {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  const all = { src: "/answers/", skill: "explain-event", subject: "42", version: "v1" };
  for (const [name, value] of Object.entries({ ...all, ...attributes })) {
    element.setAttribute(name, value);
  }
  events = [];
  for (const type of [
    ANSWER_LOADED_EVENT,
    ANSWER_STREAMING_EVENT,
    ANSWER_DONE_EVENT,
    ANSWER_REGENERATED_EVENT,
    ANSWER_ERROR_EVENT,
    ANSWER_STOPPED_EVENT,
    STORED_EVENT,
  ]) {
    element.addEventListener(type, (event) => {
      events.push({ type, detail: (event as CustomEvent<AnswerEventDetail>).detail });
    });
  }
  document.body.append(element);
  return element;
}

function types(): string[] {
  return events.map((event) => event.type);
}

function regenerateShown(element: AgUiAnswer): boolean {
  return element.shadowRoot?.querySelector<HTMLElement>('[part="regenerate"]')?.hidden === false;
}

function text(element: AgUiAnswer): string {
  return element.shadowRoot?.querySelector('[part="body"]')?.textContent ?? "";
}

function fields(element: AgUiAnswer): Record<string, unknown> {
  const { state, threadId, runId, messageId, generatedAt, degraded, canRegenerate } = element;
  const shown = text(element);
  return { state, threadId, runId, messageId, generatedAt, degraded, canRegenerate, shown };
}

/** Long enough for every reply already given to be read. */
async function quiet(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

async function written(element: AgUiAnswer): Promise<void> {
  element.generate();
  await vi.waitFor(() => expect(element.state).toBe("done"));
}

const posted = (): Response => reply(recorded.postStream);

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("<ag-ui-answer> the stored answer's fields after a stream", () => {
  it("takes the date and the degraded mark from one GET, then fires stored", async () => {
    serve(posted, () => reply(edited(recorded.getDone, { degraded: true })));
    const element = mount();
    await written(element);
    await quiet();
    expect(element.generatedAt).toBe(DONE.generated_at);
    expect(element.degraded).toBe(true);
    expect(element.messageId).toBe(DONE.message_id);
    expect(asked).toEqual([POST, GET]);
    const detail = { threadId: DONE.thread_id, status: "done", canRegenerate: true };
    expect(events.slice(1)).toEqual([
      { type: ANSWER_DONE_EVENT, detail: { ...detail, generatedAt: null, degraded: false } },
      {
        type: STORED_EVENT,
        detail: { ...detail, generatedAt: DONE.generated_at, degraded: true },
      },
    ]);
  });

  it("takes them after a regenerate, from the regenerated run's answer", async () => {
    const run_id = /"runId":"(\w+)"/.exec(recorded.postRegenerate.body)?.[1];
    const generated_at = "2026-12-10T08:00:00+00:00";
    serve(
      () => reply(recorded.getDone),
      () => reply(recorded.postRegenerate),
      () => reply(edited(recorded.getDone, { run_id, generated_at })),
    );
    const element = mount({ open: "" });
    await vi.waitFor(() => expect(element.generatedAt).toBe(DONE.generated_at));
    await written(element);
    await vi.waitFor(() => expect(element.generatedAt).toBe(generated_at));
    expect(asked).toEqual([GET, POST, GET]);
    expect(types().slice(-2)).toEqual([ANSWER_REGENERATED_EVENT, STORED_EVENT]);
  });

  it("shows the answer when its run finishes, and asks only once the response has closed", async () => {
    let stream: Held | undefined;
    serve(
      (init) => {
        stream = held(recorded.postStream, init.signal as AbortSignal);
        return stream.response;
      },
      () => reply(recorded.getDone),
    );
    const element = mount();
    await written(element);
    expect(types()).toEqual([ANSWER_STREAMING_EVENT, ANSWER_DONE_EVENT]);
    expect(stream?.cancel).not.toHaveBeenCalled();
    stream?.push(": django-ag-ui heartbeat\n\n");
    await quiet();
    expect(asked).toEqual([POST]);
    stream?.close();
    await vi.waitFor(() => expect(element.generatedAt).toBe(DONE.generated_at));
    expect(asked).toEqual([POST, GET]);
  });

  it("keeps a finished answer whose connection then breaks or says more, and still asks once", async () => {
    const ends: ((stream: Held) => void)[] = [
      (stream) => stream.fail(),
      (stream) => {
        stream.push('data: {"type":"RUN_ERROR","message":"late"}\n\ndata: not json\n\n');
        stream.close();
      },
    ];
    for (const end of ends) {
      let stream: Held | undefined;
      serve(
        (init) => {
          stream = held(recorded.postStream, init.signal as AbortSignal);
          return stream.response;
        },
        () => reply(recorded.getDone),
      );
      const element = mount();
      await written(element);
      const before = fields(element);
      end(stream as Held);
      await quiet();
      expect(fields(element)).toEqual({ ...before, generatedAt: DONE.generated_at });
      expect(types()).toEqual([ANSWER_STREAMING_EVENT, ANSWER_DONE_EVENT, STORED_EVENT]);
      expect(asked).toEqual([POST, GET]);
    }
  });

  it("changes nothing for a followed run the server still calls running, and does not ask again", async () => {
    serve(
      () => reply(recorded.sharedGetRunning),
      () => reply(recorded.sharedEventsReplay),
      () => reply(recorded.sharedGetRunning),
    );
    const element = mount({ open: "" });
    await vi.waitFor(() => expect(asked).toHaveLength(3));
    await quiet();
    expect(asked).toEqual([GET, EVENTS, GET]);
    expect(fields(element)).toEqual({
      state: "done",
      threadId: SHARED.thread_id,
      runId: SHARED.run_id,
      messageId: SHARED.message_id,
      generatedAt: null,
      degraded: false,
      canRegenerate: false,
      shown: "Event 42 was explained for everyone.",
    });
    expect(types()).toEqual([ANSWER_STREAMING_EVENT, ANSWER_DONE_EVENT]);
  });

  it("takes a followed run's fields when the server already calls it done", async () => {
    serve(
      () => reply(recorded.sharedGetRunning),
      () => reply(recorded.sharedEventsReplay),
      () => reply(recorded.sharedGetDone),
    );
    const element = mount({ open: "" });
    await vi.waitFor(() => expect(element.generatedAt).toBe(SHARED.generated_at));
  });

  it.each<[string, () => Answer]>([
    ["a network error", () => Promise.reject(new TypeError("offline"))],
    ["a 404", () => reply(recorded.get404)],
    ["a 500 with a whole body", () => reply({ ...recorded.getDone, status: 500 })],
    ["a body that is not JSON", () => reply({ ...recorded.getDone, body: "<h1>Signed out</h1>" })],
    ["a running body", () => reply(edited(recorded.getRunning, { run_id: DONE.run_id }))],
    [
      "a running body that has a text and a date",
      () => reply(edited(recorded.getDone, { status: "running" })),
    ],
    ["another run's answer", () => reply(edited(recorded.getDone, { run_id: "another" }))],
    ["an answer that names no run", () => reply(edited(recorded.getDone, { run_id: undefined }))],
  ])("leaves the answer as it was on %s", async (_name, answer) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    serve(posted, () => gate.then(answer));
    const element = mount();
    await written(element);
    await vi.waitFor(() => expect(asked).toEqual([POST, GET]));
    const before = fields(element);
    expect(before).toMatchObject({ state: "done", messageId: DONE.message_id, generatedAt: null });
    release();
    await quiet();
    expect(fields(element)).toEqual(before);
    expect(types()).toEqual([ANSWER_STREAMING_EVENT, ANSWER_DONE_EVENT]);
    expect(asked).toEqual([POST, GET]);
  });

  it("asks nothing after a stream that named no run, since no reply could be matched to it", async () => {
    const body = 'data: {"type":"RUN_STARTED"}\n\ndata: {"type":"RUN_FINISHED"}\n\n';
    serve(
      () => reply({ ...recorded.postStream, body }),
      () => reply(edited(recorded.getDone, { run_id: null })),
    );
    const element = mount();
    await written(element);
    await quiet();
    expect(asked).toEqual([POST]);
    expect(element.generatedAt).toBeNull();
  });
});

describe("<ag-ui-answer> Regenerate after a stream", () => {
  it("hides when the stored answer says this reader may not, before stored fires", async () => {
    serve(posted, () => reply(edited(recorded.getDone, { can_regenerate: false })));
    const element = mount();
    // Read inside the events: the GET may be answered before the test next looks.
    const seen: unknown[] = [];
    for (const type of [ANSWER_DONE_EVENT, STORED_EVENT]) {
      element.addEventListener(type, () => {
        seen.push([type, element.canRegenerate, regenerateShown(element)]);
      });
    }
    await written(element);
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen).toEqual([
      [ANSWER_DONE_EVENT, true, true],
      [STORED_EVENT, false, false],
    ]);
    expect(events.at(-1)?.detail.canRegenerate).toBe(false);
    element.generate();
    await quiet();
    expect(asked).toEqual([POST, GET]);
  });

  it.each([true, undefined])("stays when the stored answer says %s", async (can_regenerate) => {
    serve(posted, () => reply(edited(recorded.getDone, { can_regenerate })));
    const element = mount();
    await written(element);
    await vi.waitFor(() => expect(types()).toContain(STORED_EVENT));
    expect(element.canRegenerate).toBe(true);
    expect(regenerateShown(element)).toBe(true);
  });

  it.each([true, undefined])(
    "shows after a followed run when the running body said false and the stored one says %s",
    async (can_regenerate) => {
      serve(
        () => reply(recorded.sharedGetRunning),
        () => reply(recorded.sharedEventsReplay),
        () => reply(edited(recorded.sharedGetDone, { can_regenerate })),
      );
      const element = mount({ open: "" });
      await vi.waitFor(() => expect(types()).toContain(STORED_EVENT));
      expect(element.canRegenerate).toBe(true);
      expect(regenerateShown(element)).toBe(true);
    },
  );

  const refused = { can_regenerate: false };

  it.each<[string, () => Answer]>([
    ["a failed GET", () => Promise.reject(new TypeError("offline"))],
    ["a 500", () => reply({ ...edited(recorded.getDone, refused), status: 500 })],
    ["a running reply", () => reply(edited(recorded.getDone, { ...refused, status: "running" }))],
    ["another run", () => reply(edited(recorded.getDone, { ...refused, run_id: "another" }))],
  ])("stays as it was on %s", async (_name, answer) => {
    serve(posted, answer);
    const element = mount();
    await written(element);
    await quiet();
    expect(asked).toEqual([POST, GET]);
    expect(element.canRegenerate).toBe(true);
    expect(regenerateShown(element)).toBe(true);
  });
});

const NEWER: [string, (element: AgUiAnswer) => void][] = [
  ["src", (element) => element.setAttribute("src", "/elsewhere/")],
  ["skill", (element) => element.setAttribute("skill", "other")],
  ["subject", (element) => element.setAttribute("subject", "43")],
  ["version", (element) => element.setAttribute("version", "v2")],
  ["a regenerate", (element) => element.generate()],
  ["a removal", (element) => element.remove()],
];

describe("<ag-ui-answer> moving on from a streamed answer", () => {
  it.each(NEWER)("drops a reply that comes after %s", async (_name, move) => {
    let answer: (response: Response) => void = () => undefined;
    // The next load shows the same run, so that only the late reply's age can tell it apart.
    serve(
      posted,
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
      () => reply(recorded.getDone),
    );
    const element = mount();
    await written(element);
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    move(element);
    expect(inits[1]?.signal?.aborted).toBe(true);
    await quiet();
    const before = fields(element);
    answer(reply(edited(recorded.getDone, { degraded: true, generated_at: "late" })));
    await quiet();
    expect(fields(element)).toEqual(before);
    expect(types()).not.toContain(STORED_EVENT);
  });

  it.each(NEWER)(
    "stops waiting for the close on %s, and asks nothing for it",
    async (_name, move) => {
      serve(
        (init) => held(recorded.postStream, init.signal as AbortSignal).response,
        () => reply(recorded.getDone),
      );
      const element = mount();
      const getHeaders = vi.fn(() => ({}));
      element.getHeaders = getHeaders;
      await written(element);
      expect(inits[0]?.signal?.aborted).toBe(false);
      move(element);
      await quiet();
      expect(inits[0]?.signal?.aborted).toBe(true);
      const next = element.isConnected ? 1 : 0;
      expect(asked).toHaveLength(1 + next);
      expect(getHeaders).toHaveBeenCalledTimes(1 + next);
      expect(types()).not.toContain(STORED_EVENT);
    },
  );

  it("asks nothing for an answer that finished while the element was out of the document", async () => {
    const frames = recorded.postStream.body.split(/(?<=\n\n)/);
    let stream: Held | undefined;
    serve(
      (init) => {
        const start = { ...recorded.postStream, body: frames[0] as string };
        stream = held(start, init.signal as AbortSignal);
        return stream.response;
      },
      () => reply(recorded.getDone),
    );
    const element = mount();
    element.generate();
    await vi.waitFor(() => expect(element.runId).toBe(DONE.run_id));
    element.remove();
    stream?.push(frames.slice(1).join(""));
    await vi.waitFor(() => expect(element.state).toBe("done"));
    await quiet();
    expect(inits[0]?.signal?.aborted).toBe(true);
    expect(asked).toEqual([POST]);
    document.body.append(element);
    await quiet();
    expect(asked).toEqual([POST]);
    expect(element.state).toBe("done");
  });
});

describe("<ag-ui-answer> the quiet GET", () => {
  it("draws nothing: no loading state, no second announcement, the footer as it was", async () => {
    let answer: (response: Response) => void = () => undefined;
    serve(
      posted,
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const element = mount({
      "data-answer-note": "From the import log",
      "data-message-actions": "copy,feedback",
    });
    const footers: FooterMessage[] = [];
    element.renderMessageFooter = (message) => {
      footers.push(message);
      return document.createElement("small");
    };
    const dispose = vi.fn();
    element.disposeMessageFooter = dispose;
    let changes: MutationObserver | undefined;
    let changed = 0;
    element.addEventListener(ANSWER_DONE_EVENT, () => {
      changes = new MutationObserver((records) => {
        changed += records.length;
      });
      changes.observe(element.shadowRoot as ShadowRoot, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
    });
    await written(element);
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    answer(reply(recorded.getDone));
    await vi.waitFor(() => expect(element.generatedAt).toBe(DONE.generated_at));
    await quiet();
    changes?.disconnect();
    expect(changes).toBeDefined();
    expect(changed).toBe(0);
    expect(dispose).not.toHaveBeenCalled();
    expect(footers.map((message) => message.restored)).toEqual([false]);
    element.remove();
    document.body.append(element);
    expect(footers.map((message) => message.restored)).toEqual([false, true]);
  });

  it("goes with the headers and credentials of the element's own GET", async () => {
    serve(
      () => reply(recorded.get404),
      posted,
      () => reply(recorded.getDone),
    );
    const element = mount();
    let token = 0;
    element.headers = { "X-Tenant": "example" };
    element.getHeaders = async () => ({ "X-Token": String(++token) });
    element.credentials = "include";
    element.shadowRoot?.querySelector<HTMLElement>('[part="trigger"]')?.click();
    await vi.waitFor(() => expect(element.generatedAt).toBe(DONE.generated_at));
    expect(asked).toEqual([GET, POST, GET]);
    const sent = inits.map((init) =>
      Object.fromEntries([...new Headers(init.headers)].map(([k, v]) => [k.toLowerCase(), v])),
    );
    expect(sent[2]).toEqual({ ...sent[0], "x-token": "3" });
    expect(sent[2]).toMatchObject({ accept: "application/json", "x-tenant": "example" });
    expect(inits.map((init) => init.credentials)).toEqual(["include", "include", "include"]);
  });
});
