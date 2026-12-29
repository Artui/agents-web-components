import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AgUiAnswer,
  ANSWER_DONE_EVENT,
  ANSWER_ERROR_EVENT,
  ANSWER_LOADED_EVENT,
  ANSWER_REGENERATED_EVENT,
  ANSWER_STREAMING_EVENT,
  ANSWER_TAG,
  type AnswerEventDetail,
  defineAnswer,
} from "../src/answer.js";
import recorded from "./fixtures/answers.json";

interface Recorded {
  readonly status: number;
  readonly content_type: string;
  readonly body: string;
}

const ANSWER = "/answers/answers/explain-event/";
const EVENTS = `${ANSWER}events/?subject=42&after=0`;
const THREAD = JSON.parse(recorded.getDone.body).thread_id as string;
const GENERATED_AT = JSON.parse(recorded.getDone.body).generated_at as string;
const RUN_ID = JSON.parse(recorded.getDone.body).run_id as string;
const MESSAGE_ID = JSON.parse(recorded.getDone.body).message_id as string;
const EVENT_NAMES = [
  ANSWER_LOADED_EVENT,
  ANSWER_STREAMING_EVENT,
  ANSWER_DONE_EVENT,
  ANSWER_ERROR_EVENT,
  ANSWER_REGENERATED_EVENT,
];

function reply(captured: Recorded): Response {
  return new Response(captured.body, {
    status: captured.status,
    headers: { "Content-Type": captured.content_type },
  });
}

/** A recorded JSON body with its keys changed. */
function edited(captured: Recorded, keys: Record<string, unknown>): Recorded {
  return { ...captured, body: JSON.stringify({ ...JSON.parse(captured.body), ...keys }) };
}

/** The run id a recorded stream's RUN_STARTED names. */
function runIdOf(captured: Recorded): string {
  const started = captured.body
    .split("\n\n")
    .filter((frame) => frame.includes("data: "))
    .map((frame) => frame.slice(frame.indexOf("data: ") + 6))
    .map((data) => JSON.parse(data) as { type: string; runId?: string })
    .find((event) => event.type === "RUN_STARTED");
  return String(started?.runId);
}

type Route = (url: string, init: RequestInit) => Response | Promise<Response>;

let fetchMock: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;

function serve(route: Route): void {
  fetchMock = vi.fn(async (url: string, init: RequestInit) => route(url, init));
  vi.stubGlobal("fetch", fetchMock);
}

function requests(): string[] {
  return fetchMock.mock.calls.map(([url, init]) => `${String(init.method)} ${url}`);
}

function posts(): unknown[] {
  return fetchMock.mock.calls
    .filter(([, init]) => init.method === "POST")
    .map(([, init]) => JSON.parse(String(init.body)));
}

/** Every answer event that reaches the document: its name, detail, and whether it bubbled and crossed shadow roots. */
let seen: { type: string; detail: AnswerEventDetail; bubbles: boolean; composed: boolean }[];
const record = (event: Event): void => {
  const { type, detail, bubbles, composed } = event as CustomEvent<AnswerEventDetail>;
  seen.push({ type, detail, bubbles, composed });
};

function names(): string[] {
  return seen.map((event) => `${event.type}:${event.detail.status}`);
}

function create(attributes: Record<string, string> = {}): AgUiAnswer {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  const all = { src: "/answers/", skill: "explain-event", subject: "42", version: "v1" };
  for (const [name, value] of Object.entries({ ...all, ...attributes })) {
    element.setAttribute(name, value);
  }
  return element;
}

function mount(attributes: Record<string, string> = {}): AgUiAnswer {
  const element = create(attributes);
  document.body.append(element);
  return element;
}

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
}

async function settled(element: AgUiAnswer): Promise<void> {
  await vi.waitFor(() => {
    expect(["done", "failed", "empty"]).toContain(element.state);
  });
}

function stream(frames: readonly object[]): Response {
  const body = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("");
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

beforeEach(() => {
  document.body.replaceChildren();
  seen = [];
  for (const name of EVENT_NAMES) {
    document.addEventListener(name, record);
  }
});

afterEach(() => {
  for (const name of EVENT_NAMES) {
    document.removeEventListener(name, record);
  }
  vi.unstubAllGlobals();
});

describe("<ag-ui-answer> lifecycle events", () => {
  it("fires loaded once for a stored answer, bubbling and composed, with the body's fields", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(seen).toEqual([
      {
        type: ANSWER_LOADED_EVENT,
        detail: {
          threadId: THREAD,
          status: "done",
          generatedAt: GENERATED_AT,
          degraded: false,
          canRegenerate: true,
        },
        bubbles: true,
        composed: true,
      },
    ]);
  });

  it("fires streaming then done for a generated answer, the thread taken from the run", async () => {
    serve((_url, init) => reply(init.method === "POST" ? recorded.postStream : recorded.get404));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(names()).toEqual([`${ANSWER_STREAMING_EVENT}:generating`, `${ANSWER_DONE_EVENT}:done`]);
    expect(seen[0]?.detail.threadId).toBeNull();
    expect(seen[1]?.detail).toEqual({
      threadId: THREAD,
      status: "done",
      generatedAt: null,
      degraded: false,
      canRegenerate: true,
    });
    expect(element.runId).toBe(runIdOf(recorded.postStream));
  });

  it("fires streaming then done when it follows the run a 409 names", async () => {
    serve((url, init) =>
      reply(
        init.method === "POST"
          ? recorded.post409
          : url === EVENTS
            ? recorded.eventsReplay
            : recorded.get404,
      ),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(names()).toEqual([`${ANSWER_STREAMING_EVENT}:generating`, `${ANSWER_DONE_EVENT}:done`]);
    expect(seen[0]?.detail.threadId).toBe(THREAD);
    expect(element.runId).toBe(runIdOf(recorded.eventsReplay));
  });

  it("fires streaming then done when it follows a running answer, sending no POST", async () => {
    serve((url) => reply(url === EVENTS ? recorded.eventsReplay : recorded.getRunning));
    const element = mount();
    element.open = true;
    await settled(element);
    expect(names()).toEqual([`${ANSWER_STREAMING_EVENT}:generating`, `${ANSWER_DONE_EVENT}:done`]);
    expect(posts()).toEqual([]);
  });

  it("fires streaming then error when the stream is cut, and error alone on a refusal", async () => {
    const parts = recorded.postStream.body.split("\n\n").slice(0, 3);
    serve((_url, init) =>
      init.method === "POST"
        ? new Response(`${parts.join("\n\n")}\n\n`, {
            headers: { "Content-Type": "text/event-stream" },
          })
        : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(names()).toEqual([
      `${ANSWER_STREAMING_EVENT}:generating`,
      `${ANSWER_ERROR_EVENT}:failed`,
    ]);

    seen = [];
    serve(() => new Response("no", { status: 500 }));
    const refused = mount({ subject: "43" });
    part(refused, "trigger").click();
    await settled(refused);
    expect(names()).toEqual([`${ANSWER_ERROR_EVENT}:failed`]);
  });

  it("fires regenerated, not done, when Regenerate's run finishes", async () => {
    serve((_url, init) =>
      reply(init.method === "POST" ? recorded.postRegenerate : recorded.getDone),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    part(element, "regenerate").click();
    await vi.waitFor(() => {
      expect(seen).toHaveLength(3);
    });
    expect(names()).toEqual([
      `${ANSWER_LOADED_EVENT}:done`,
      `${ANSWER_STREAMING_EVENT}:generating`,
      `${ANSWER_REGENERATED_EVENT}:done`,
    ]);
    expect(seen[2]?.detail.generatedAt).toBeNull();
    expect(element.runId).toBe(runIdOf(recorded.postRegenerate));
  });

  it("fires regenerated when a regenerate is answered by a running run it follows", async () => {
    serve((url, init) =>
      reply(
        init.method === "POST"
          ? recorded.post409
          : url === EVENTS
            ? recorded.eventsReplay
            : recorded.getDone,
      ),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    element.generate();
    await vi.waitFor(() => {
      expect(seen).toHaveLength(3);
    });
    expect(seen[2]?.type).toBe(ANSWER_REGENERATED_EVENT);
  });

  it("fires nothing for a run a discard cut short", async () => {
    let finish: (response: Response) => void = () => undefined;
    serve(
      (_url, init) =>
        new Promise<Response>((resolve) => {
          if (init.method === "POST") {
            finish = resolve;
          } else {
            resolve(reply(recorded.get404));
          }
        }),
    );
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => {
      expect(posts()).toHaveLength(1);
    });
    element.setAttribute("version", "v2");
    finish(reply(recorded.postStream));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(names()).toEqual([`${ANSWER_LOADED_EVENT}:empty`]);
    expect(posts()).toHaveLength(1);
    expect(element.state).toBe("empty");
  });
});

describe("<ag-ui-answer> answer fields", () => {
  it("reads the latest body, ids included", async () => {
    const body = edited(recorded.getDone, { degraded: true, can_regenerate: false });
    serve(() => reply(body));
    const element = mount();
    expect([element.threadId, element.runId, element.messageId, element.generatedAt]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect([element.degraded, element.canRegenerate]).toEqual([false, true]);
    part(element, "trigger").click();
    await settled(element);
    expect({
      threadId: element.threadId,
      runId: element.runId,
      messageId: element.messageId,
      generatedAt: element.generatedAt,
      degraded: element.degraded,
      canRegenerate: element.canRegenerate,
    }).toEqual({
      threadId: THREAD,
      runId: RUN_ID,
      messageId: MESSAGE_ID,
      generatedAt: GENERATED_AT,
      degraded: true,
      canRegenerate: false,
    });
    expect(seen[0]?.detail.degraded).toBe(true);
  });

  it("reads a body's ids as null when they are absent or not strings", async () => {
    serve(() => reply(edited(recorded.getDone, { run_id: 7, message_id: null, generated_at: 1 })));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect([element.runId, element.messageId, element.generatedAt]).toEqual([null, null, null]);
  });

  it("keeps the body's thread when the run names none, and reads no run id from it", async () => {
    serve((url) =>
      url === EVENTS
        ? stream([
            { type: "RUN_STARTED", threadId: 5 },
            { type: "TEXT_MESSAGE_CONTENT", messageId: "m", delta: "hi" },
            { type: "RUN_FINISHED" },
          ])
        : reply(recorded.getRunning),
    );
    const element = mount();
    element.open = true;
    await settled(element);
    expect(element.state).toBe("done");
    expect(element.threadId).toBe(THREAD);
    expect(element.runId).toBeNull();
  });

  it("names a streamed answer's message as a later GET does", async () => {
    let stored: Recorded = recorded.get404;
    serve((_url, init) => reply(init.method === "POST" ? recorded.postStream : stored));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    const streamed = element.messageId;
    expect(streamed).toBe(MESSAGE_ID);

    stored = recorded.getDone;
    element.setAttribute("version", "v2");
    expect(element.messageId).toBeNull();
    await settled(element);
    expect(names().at(-1)).toBe(`${ANSWER_LOADED_EVENT}:done`);
    expect(element.messageId).toBe(streamed);
  });

  it("names a followed answer's message as a later GET does", async () => {
    let stored: Recorded = recorded.sharedGetRunning;
    serve((url) => reply(url === EVENTS ? recorded.sharedEventsReplay : stored));
    const element = mount();
    element.open = true;
    await settled(element);
    const streamed = element.messageId;
    expect(streamed).toBe(JSON.parse(recorded.sharedGetDone.body).message_id);

    stored = recorded.sharedGetDone;
    element.setAttribute("version", "v2");
    await settled(element);
    expect(element.messageId).toBe(streamed);
  });

  it("takes the regenerated message's id over the stored one's", async () => {
    serve((_url, init) =>
      reply(init.method === "POST" ? recorded.postRegenerate : recorded.getDone),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.messageId).toBe(MESSAGE_ID);
    element.generate();
    await settled(element);
    expect(recorded.postRegenerate.body).toContain(`"messageId":"${element.messageId}"`);
    expect(element.messageId).not.toBe(MESSAGE_ID);
  });

  it("names the last message of a run that writes several", async () => {
    serve((_url, init) =>
      init.method === "POST"
        ? stream([
            { type: "RUN_STARTED", threadId: "t", runId: "r" },
            { type: "TEXT_MESSAGE_CONTENT", messageId: "first", delta: "Let me look." },
            { type: "TEXT_MESSAGE_CONTENT", messageId: "last", delta: "The answer." },
            { type: "RUN_FINISHED" },
          ])
        : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    expect(element.messageId).toBe("last");
  });

  it("names no message once a stream has failed, since none is shown", async () => {
    let push: (frame: object) => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        push = (frame) =>
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`));
      },
    });
    serve((_url, init) =>
      init.method === "POST"
        ? new Response(body, { headers: { "Content-Type": "text/event-stream" } })
        : reply(recorded.get404),
    );
    const element = mount();
    part(element, "trigger").click();
    push({ type: "TEXT_MESSAGE_CONTENT", messageId: "cut", delta: "Half an ans" });
    await vi.waitFor(() => expect(element.messageId).toBe("cut"));
    push({ type: "RUN_ERROR", message: "the model is down" });
    await settled(element);
    expect(element.state).toBe("failed");
    expect(element.messageId).toBeNull();
  });

  it("drops every field on a discard, and takes none from a body that arrives after it", async () => {
    let answer: (response: Response) => void = () => undefined;
    serve(() => reply(edited(recorded.getDone, { degraded: true })));
    const element = mount();
    part(element, "trigger").click();
    await settled(element);
    serve(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    element.setAttribute("subject", "43");
    expect([element.threadId, element.runId, element.generatedAt, element.degraded]).toEqual([
      null,
      null,
      null,
      false,
    ]);
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    element.setAttribute("subject", "44");
    answer(reply(recorded.sharedGetDone));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([element.threadId, element.runId, element.canRegenerate]).toEqual([null, null, true]);
  });
});

describe("<ag-ui-answer> open from code", () => {
  it("GETs once on open = true, and shows the empty state on a 404 with no POST", async () => {
    serve(() => reply(recorded.get404));
    const element = mount();
    element.open = true;
    expect(element.open).toBe(true);
    expect(element.hasAttribute("open")).toBe(true);
    expect(part(element, "panel").hidden).toBe(false);
    await settled(element);
    expect(requests()).toEqual([`GET ${ANSWER}?subject=42`]);
    expect(element.state).toBe("empty");
    expect(part(element, "status").textContent).toBe("No answer yet.");
    expect(part(element, "generate").hidden).toBe(false);
    expect(part(element, "generate").textContent).toBe("Write the answer");
    expect(part(element, "regenerate").hidden).toBe(true);
    expect(names()).toEqual([`${ANSWER_LOADED_EVENT}:empty`]);
  });

  it("writes the answer from the empty state's control, with one POST of the subject", async () => {
    serve((_url, init) => reply(init.method === "POST" ? recorded.postStream : recorded.get404));
    const element = mount();
    element.open = true;
    await settled(element);
    part(element, "generate").click();
    await vi.waitFor(() => {
      expect(element.state).toBe("done");
    });
    expect(posts()).toEqual([{ subject: "42" }]);
    expect(part(element, "generate").hidden).toBe(true);
    expect(names()).toEqual([
      `${ANSWER_LOADED_EVENT}:empty`,
      `${ANSWER_STREAMING_EVENT}:generating`,
      `${ANSWER_DONE_EVENT}:done`,
    ]);
  });

  it("opens and closes on the attribute, and reflects a click to it", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    element.setAttribute("open", "");
    expect(part(element, "panel").hidden).toBe(false);
    await settled(element);
    element.removeAttribute("open");
    expect(part(element, "panel").hidden).toBe(true);
    expect(part(element, "trigger").getAttribute("aria-expanded")).toBe("false");
    part(element, "trigger").click();
    expect(element.hasAttribute("open")).toBe(true);
    part(element, "trigger").click();
    expect(element.hasAttribute("open")).toBe(false);
    element.open = false;
    expect(requests()).toEqual([`GET ${ANSWER}?subject=42`]);
  });

  it("waits for the connection when open is set first, then GETs the right URL once", async () => {
    serve(() => reply(recorded.get404));
    defineAnswer();
    const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
    element.setAttribute("open", "");
    element.setAttribute("src", "/answers/");
    element.setAttribute("skill", "explain-event");
    element.setAttribute("subject", "42");
    expect(element.open).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    document.body.append(element);
    await settled(element);
    expect(requests()).toEqual([`GET ${ANSWER}?subject=42`]);
    expect(posts()).toEqual([]);
  });

  it("follows an open set while disconnected when it is connected again", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    element.remove();
    element.open = true;
    expect(fetchMock).not.toHaveBeenCalled();
    document.body.append(element);
    await settled(element);
    expect(part(element, "panel").hidden).toBe(false);
    expect(requests()).toEqual([`GET ${ANSWER}?subject=42`]);
  });

  it("never shows the empty state for a 404 that arrives after an identity change", async () => {
    const answers: ((response: Response) => void)[] = [];
    serve(
      () =>
        new Promise<Response>((resolve) => {
          answers.push(resolve);
        }),
    );
    const element = mount();
    element.open = true;
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    element.setAttribute("version", "v2");
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    answers[0]?.(reply(recorded.get404));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(element.state).toBe("loading");
    expect(seen).toEqual([]);
    answers[1]?.(reply(recorded.getDone));
    await settled(element);
    expect(names()).toEqual([`${ANSWER_LOADED_EVENT}:done`]);
  });

  it("ends open with one GET for the new subject, whichever order open and subject are set", async () => {
    for (const openFirst of [true, false]) {
      document.body.replaceChildren();
      seen.length = 0;
      serve(() => reply(recorded.getDone));
      const element = mount();
      if (openFirst) {
        element.open = true;
        element.setAttribute("subject", "43");
      } else {
        element.setAttribute("subject", "43");
        element.open = true;
      }
      expect(element.open).toBe(true);
      expect(element.hasAttribute("open")).toBe(true);
      expect(part(element, "panel").hidden).toBe(false);
      await settled(element);
      const live = fetchMock.mock.calls.filter(([, init]) => !init.signal?.aborted);
      expect(live.map(([url]) => url)).toEqual([`${ANSWER}?subject=43`]);
      expect(requests()).toEqual([`GET ${ANSWER}?subject=43`]);
      expect(names()).toEqual([`${ANSWER_LOADED_EVENT}:done`]);
      expect(element.open).toBe(true);
      expect(part(element, "panel").hidden).toBe(false);
    }
  });

  it.each([
    ["src", "/elsewhere/", "/elsewhere/answers/explain-event/?subject=42"],
    ["skill", "other", `/answers/answers/other/?subject=42`],
    ["subject", "43", `${ANSWER}?subject=43`],
    ["version", "v2", `${ANSWER}?subject=42`],
  ])("keeps open and GETs the new answer once when %s changes", async (name, value, url) => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    element.open = true;
    await settled(element);
    element.setAttribute(name, value);
    expect(element.open).toBe(true);
    expect(element.hasAttribute("open")).toBe(true);
    expect(part(element, "panel").hidden).toBe(false);
    expect(part(element, "trigger").getAttribute("aria-expanded")).toBe("true");
    expect(element.state).toBe("loading");
    await settled(element);
    expect(requests()).toEqual([`GET ${ANSWER}?subject=42`, `GET ${url}`]);
    expect(names()).toEqual([`${ANSWER_LOADED_EVENT}:done`, `${ANSWER_LOADED_EVENT}:done`]);
    expect(element.open).toBe(true);
  });

  it("shows the empty state, with no POST, when the new answer's GET is a 404", async () => {
    serve((url) => reply(url.endsWith("subject=43") ? recorded.get404 : recorded.getDone));
    const element = mount();
    element.open = true;
    await settled(element);
    element.setAttribute("subject", "43");
    await vi.waitFor(() => {
      expect(element.state).toBe("empty");
    });
    expect(posts()).toEqual([]);
    expect(element.open).toBe(true);
    expect(part(element, "generate").hidden).toBe(false);
    expect(part(element, "body").textContent).toBe("");
    expect(names()).toEqual([`${ANSWER_LOADED_EVENT}:done`, `${ANSWER_LOADED_EVENT}:empty`]);
  });

  it("drops the answer shown but sends nothing and stays closed when closed", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    element.open = true;
    await settled(element);
    element.open = false;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const [name, value] of [
      ["src", "/elsewhere/"],
      ["skill", "other"],
      ["subject", "43"],
      ["version", "v2"],
    ] as const) {
      element.setAttribute(name, value);
      expect(element.open).toBe(false);
      expect(element.hasAttribute("open")).toBe(false);
      expect(part(element, "panel").hidden).toBe(true);
      expect(element.state).toBe("idle");
      expect(part(element, "body").textContent).toBe("");
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    element.open = true;
    await settled(element);
    expect(requests().at(-1)).toBe("GET /elsewhere/answers/other/?subject=43");
  });

  it("GETs the new answer on reconnecting an open element whose identity changed while away", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    element.open = true;
    await settled(element);
    element.remove();
    element.setAttribute("subject", "43");
    expect(element.open).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    document.body.append(element);
    await vi.waitFor(() => {
      expect(requests()).toHaveLength(2);
    });
    await settled(element);
    expect(requests()[1]).toBe(`GET ${ANSWER}?subject=43`);
    expect(part(element, "panel").hidden).toBe(false);
    expect(element.open).toBe(true);
  });

  it("POSTs on a 404 when a click reopens an empty answer", async () => {
    serve((_url, init) => reply(init.method === "POST" ? recorded.postStream : recorded.get404));
    const element = mount();
    element.open = true;
    await settled(element);
    element.open = false;
    part(element, "trigger").click();
    await vi.waitFor(() => {
      expect(element.state).toBe("done");
    });
    expect(posts()).toEqual([{ subject: "42" }]);
  });
});

describe("<ag-ui-answer> generate()", () => {
  it("POSTs the subject at once and opens the panel", async () => {
    serve(() => reply(recorded.postStream));
    const element = mount();
    element.generate();
    expect(element.open).toBe(true);
    expect(element.state).toBe("generating");
    await settled(element);
    expect(requests()).toEqual([`POST ${ANSWER}`]);
    expect(posts()).toEqual([{ subject: "42" }]);
    expect(names()).toEqual([`${ANSWER_STREAMING_EVENT}:generating`, `${ANSWER_DONE_EVENT}:done`]);
  });

  it("fires loaded when the server answers its POST with the stored answer", async () => {
    serve(() => reply(recorded.postCurrent));
    const element = mount();
    element.generate();
    await settled(element);
    expect(names()).toEqual([`${ANSWER_LOADED_EVENT}:done`]);
  });

  it("sends nothing more while a POST is in flight", async () => {
    serve(() => new Promise<Response>(() => undefined));
    const element = mount();
    element.generate();
    element.generate();
    part(element, "trigger").click();
    part(element, "trigger").click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(posts()).toEqual([{ subject: "42" }]);
  });

  it("takes over an open's GET with one POST", async () => {
    let getDone: (response: Response) => void = () => undefined;
    serve((_url, init) =>
      init.method === "POST"
        ? reply(recorded.postStream)
        : new Promise<Response>((resolve) => {
            getDone = resolve;
          }),
    );
    const element = mount();
    element.open = true;
    element.generate();
    getDone(reply(recorded.get404));
    await settled(element);
    expect(element.state).toBe("done");
    expect(posts()).toEqual([{ subject: "42" }]);
    expect(names()).toEqual([`${ANSWER_STREAMING_EVENT}:generating`, `${ANSWER_DONE_EVENT}:done`]);
  });

  it("regenerates a shown answer only where this reader may", async () => {
    serve((_url, init) =>
      reply(init.method === "POST" ? recorded.postRegenerate : recorded.sharedGetDone),
    );
    const shared = mount();
    shared.open = true;
    await settled(shared);
    shared.generate();
    expect(posts()).toEqual([]);

    serve((_url, init) =>
      reply(init.method === "POST" ? recorded.postRegenerate : recorded.getDone),
    );
    const own = mount({ subject: "43" });
    own.open = true;
    await settled(own);
    own.open = false;
    own.generate();
    expect(own.open).toBe(true);
    await vi.waitFor(() => {
      expect(posts()).toHaveLength(1);
    });
    expect(posts()).toEqual([{ subject: "43", regenerate: true }]);
  });

  it("does nothing on an element that is not connected", async () => {
    serve(() => reply(recorded.postStream));
    const element = create();
    element.generate();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(element.open).toBe(false);
  });

  it("fires error alone when a followed run's events answer 500", async () => {
    serve((url) =>
      url === EVENTS ? new Response("no", { status: 500 }) : reply(recorded.getRunning),
    );
    const element = mount();
    element.open = true;
    await settled(element);
    expect(names()).toEqual([`${ANSWER_ERROR_EVENT}:failed`]);
  });

  it("asks once for an open already shown, however it is set again", async () => {
    serve(() => new Response("no", { status: 500 }));
    const element = mount();
    element.open = true;
    await settled(element);
    element.open = true;
    element.setAttribute("open", "");
    element.remove();
    document.body.append(element);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(requests()).toEqual([`GET ${ANSWER}?subject=42`]);
  });

  it("writes a plain answer from failed even where the reader may not regenerate", async () => {
    serve((url, init) => {
      if (init.method === "POST") {
        return reply(recorded.postStream);
      }
      return url === EVENTS
        ? new Response("no", { status: 500 })
        : reply(edited(recorded.getRunning, { can_regenerate: false }));
    });
    const element = mount();
    element.open = true;
    await settled(element);
    expect([element.state, element.canRegenerate]).toEqual(["failed", false]);
    element.generate();
    await vi.waitFor(() => {
      expect(element.state).toBe("done");
    });
    expect(posts()).toEqual([{ subject: "42" }]);
  });
});
