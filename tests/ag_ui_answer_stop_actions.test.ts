import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAnswer } from "../src/answer/ag_ui_answer.js";
import { defineAnswer } from "../src/answer/define_answer.js";
import {
  ANSWER_DONE_EVENT,
  ANSWER_ERROR_EVENT,
  ANSWER_STOPPED_EVENT,
  ANSWER_TAG,
  FEEDBACK_EVENT,
} from "../src/constants.js";
import type { FeedbackDetail } from "../src/core/events/feedback_detail.js";
import recorded from "./fixtures/answers.json";

interface Recorded {
  readonly status: number;
  readonly content_type: string;
  readonly body: string;
}

const FRAMES = recorded.postStream.body.split("\n\n").filter((frame) => frame !== "");
const THREAD = JSON.parse(FRAMES[0]?.slice(5) ?? "{}").threadId as string;
const RUN = JSON.parse(FRAMES[0]?.slice(5) ?? "{}").runId as string;
const MESSAGE = JSON.parse(FRAMES[1]?.slice(5) ?? "{}").messageId as string;

function reply(captured: Recorded): Response {
  return new Response(captured.body, {
    status: captured.status,
    headers: { "Content-Type": captured.content_type },
  });
}

/** The recorded run's first `frames` frames, then a stream that stays open until the reader aborts. */
function openStream(frames: number, signal: AbortSignal): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`${FRAMES.slice(0, frames).join("\n\n")}\n\n`));
      signal.addEventListener("abort", () => controller.error(signal.reason));
    },
  });
  return new Response(body, { headers: { "Content-Type": recorded.postStream.content_type } });
}

type Route = (url: string, init: RequestInit) => Response | Promise<Response>;

let fetchMock: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;

function serve(route: Route): void {
  fetchMock = vi.fn(async (url: string, init: RequestInit) => route(url, init));
  vi.stubGlobal("fetch", fetchMock);
}

function posts(): unknown[] {
  return fetchMock.mock.calls
    .filter(([, init]) => init.method === "POST")
    .map(([, init]) => JSON.parse(String(init.body)));
}

/** A 404 GET, then a POST whose stream draws `frames` frames and stays open; later POSTs stream the whole run. */
function serveStalled(frames: number): void {
  let first = true;
  serve((_url, init) => {
    if (init.method !== "POST") {
      return reply(recorded.get404);
    }
    if (first) {
      first = false;
      return openStream(frames, init.signal as AbortSignal);
    }
    return reply(recorded.postStream);
  });
}

function mount(attributes: Record<string, string> = {}): AgUiAnswer {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  const all = { src: "/answers/", skill: "explain-event", subject: "42", version: "v1" };
  for (const [name, value] of Object.entries({ ...all, ...attributes })) {
    element.setAttribute(name, value);
  }
  document.body.append(element);
  return element;
}

function part(element: AgUiAnswer, name: string): HTMLElement | null {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) ?? null;
}

function shown(element: AgUiAnswer, name: string): boolean {
  const node = part(element, name);
  return node !== null && !node.hidden;
}

async function streaming(element: AgUiAnswer, text: string): Promise<void> {
  await vi.waitFor(() => expect(part(element, "body")?.textContent).toContain(text));
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("<ag-ui-answer> stop", () => {
  it("draws a Stop control only while the answer is written, and Stop keeps the partial text", async () => {
    serveStalled(4);
    const element = mount();
    const events: string[] = [];
    for (const type of [ANSWER_STOPPED_EVENT, ANSWER_ERROR_EVENT, ANSWER_DONE_EVENT]) {
      element.addEventListener(type, () => events.push(type));
    }
    expect(shown(element, "stop")).toBe(false);
    part(element, "trigger")?.click();
    await streaming(element, "Event 42");
    expect(element.state).toBe("generating");
    expect(shown(element, "stop")).toBe(true);
    expect(part(element, "stop")?.textContent).toBe("Stop");
    part(element, "stop")?.click();
    expect(element.state).toBe("stopped");
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(element.state).toBe("stopped");
    expect(part(element, "body")?.textContent).toBe("Event 42");
    expect(part(element, "status")?.textContent).toBe("Stopped.");
    expect(shown(element, "stop")).toBe(false);
    expect(shown(element, "regenerate")).toBe(true);
    expect(shown(element, "generate")).toBe(false);
    expect(events).toEqual([ANSWER_STOPPED_EVENT]);
    expect(fetchMock.mock.calls[1]?.[1].signal?.aborted).toBe(true);
  });

  it("does nothing from stop() unless an answer is being written", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    element.stop();
    expect(element.state).toBe("idle");
    part(element, "trigger")?.click();
    element.stop();
    expect(element.state).toBe("loading");
    await vi.waitFor(() => expect(element.state).toBe("done"));
    element.stop();
    expect(element.state).toBe("done");
  });

  it("regenerates a stopped answer with regenerate: true, and draws the new run", async () => {
    serveStalled(3);
    const element = mount();
    part(element, "trigger")?.click();
    await streaming(element, "Event");
    element.stop();
    part(element, "regenerate")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(posts()).toEqual([{ subject: "42" }, { subject: "42", regenerate: true }]);
    expect(part(element, "body")?.textContent).toContain("was created by the importer.");
  });

  it("writes a stopped answer again, without regenerate, for a reader who may not regenerate", async () => {
    let first = true;
    serve((url, init) => {
      if (url.includes("/events/")) {
        return openStream(3, init.signal as AbortSignal);
      }
      if (init.method !== "POST") {
        return reply(recorded.get404);
      }
      if (first) {
        first = false;
        const body = JSON.stringify({ thread_id: THREAD, can_regenerate: false });
        return new Response(body, { status: 409, headers: { "Content-Type": "application/json" } });
      }
      return reply(recorded.postStream);
    });
    const element = mount();
    part(element, "trigger")?.click();
    await streaming(element, "Event");
    element.stop();
    expect(element.canRegenerate).toBe(false);
    expect(shown(element, "regenerate")).toBe(false);
    expect(shown(element, "generate")).toBe(true);
    part(element, "generate")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(posts()).toEqual([{ subject: "42" }, { subject: "42" }]);
  });

  it("drops the stopped answer on an identity change", async () => {
    serveStalled(3);
    const element = mount();
    part(element, "trigger")?.click();
    await streaming(element, "Event");
    element.stop();
    element.setAttribute("subject", "43");
    expect(part(element, "body")?.textContent).toBe("");
    expect(element.state).not.toBe("stopped");
  });
});

describe("<ag-ui-answer> message actions", () => {
  it("draws no action row without data-message-actions", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount();
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "message-actions")).toBeNull();
    expect(part(element, "message-action-copy")).toBeNull();
  });

  it("draws copy and rating on a stored answer, and a thumb fires ag-ui-feedback with its ids", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount({ "data-message-actions": "copy,feedback" });
    const ratings: FeedbackDetail[] = [];
    const outer = (event: Event) => ratings.push((event as CustomEvent<FeedbackDetail>).detail);
    document.addEventListener(FEEDBACK_EVENT, outer);
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    const row = part(element, "message-actions");
    expect(row?.getAttribute("aria-label")).toBe("Answer actions");
    expect(part(element, "message-action-copy")?.getAttribute("aria-label")).toBe("Copy answer");
    expect(part(element, "message-action-copy")?.closest(".body")).toBeNull();
    part(element, "message-action-up")?.click();
    document.removeEventListener(FEEDBACK_EVENT, outer);
    expect(ratings).toEqual([
      {
        content: "Event 42 was created by the importer.",
        rating: "up",
        withdrawn: false,
        messageId: MESSAGE,
        threadId: THREAD,
        runId: RUN,
      },
    ]);
    expect(part(element, "message-action-up")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("leaves runId out of a rating when the answer names no run", async () => {
    const body = { ...JSON.parse(recorded.getDone.body), run_id: undefined };
    serve(
      () => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }),
    );
    const element = mount({ "data-message-actions": "feedback" });
    const ratings: FeedbackDetail[] = [];
    element.addEventListener(FEEDBACK_EVENT, (event) =>
      ratings.push((event as CustomEvent<FeedbackDetail>).detail),
    );
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    part(element, "message-action-up")?.click();
    expect(ratings).toHaveLength(1);
    expect("runId" in (ratings[0] as object)).toBe(false);
    expect(ratings[0]?.messageId).toBe(MESSAGE);
  });

  it("holds one rating at most, and says when it was taken back", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount({ "data-message-actions": "feedback" });
    const ratings: FeedbackDetail[] = [];
    element.addEventListener(FEEDBACK_EVENT, (event) =>
      ratings.push((event as CustomEvent<FeedbackDetail>).detail),
    );
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    const pressed = () =>
      ["up", "down"].map((each) =>
        part(element, `message-action-${each}`)?.getAttribute("aria-pressed"),
      );

    part(element, "message-action-up")?.click();
    part(element, "message-action-down")?.click();
    expect(pressed()).toEqual(["false", "true"]);
    part(element, "message-action-down")?.click();

    expect(pressed()).toEqual(["false", "false"]);
    expect(ratings.map((detail) => [detail.rating, detail.withdrawn])).toEqual([
      ["up", false],
      ["down", false],
      ["down", true],
    ]);
  });

  it("rates a streamed answer by the message the stream wrote", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postStream) : reply(recorded.get404),
    );
    const element = mount({ "data-message-actions": "feedback" });
    const ratings: FeedbackDetail[] = [];
    element.addEventListener(FEEDBACK_EVENT, (event) =>
      ratings.push((event as CustomEvent<FeedbackDetail>).detail),
    );
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(element.messageId).toBe(MESSAGE);
    expect(part(element, "message-action-copy")).toBeNull();
    part(element, "message-action-down")?.click();
    expect(ratings.map((detail) => [detail.rating, detail.messageId, detail.runId])).toEqual([
      ["down", MESSAGE, RUN],
    ]);
  });

  it("copies the stopped answer's partial text", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    serveStalled(4);
    const element = mount({ "data-message-actions": "copy" });
    part(element, "trigger")?.click();
    await streaming(element, "Event 42");
    expect(part(element, "message-actions")).toBeNull();
    element.stop();
    part(element, "message-action-copy")?.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("Event 42"));
  });

  it("offers no rating for an answer without a message id, and no row for a stop before any text", async () => {
    serveStalled(1);
    const element = mount({ "data-message-actions": "copy,feedback" });
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.threadId).toBe(THREAD));
    element.stop();
    expect(part(element, "message-actions")).toBeNull();
    const body = { ...JSON.parse(recorded.getDone.body), message_id: undefined };
    serve(
      () => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }),
    );
    element.setAttribute("subject", "43");
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "message-action-copy")).not.toBeNull();
    expect(part(element, "message-action-up")).toBeNull();
  });

  it("drops the row when a regenerate starts, so a new answer is rated afresh", async () => {
    serve((_url, init) =>
      init.method === "POST" ? reply(recorded.postRegenerate) : reply(recorded.getDone),
    );
    const element = mount({ "data-message-actions": "feedback" });
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    part(element, "message-action-up")?.click();
    element.generate();
    expect(part(element, "message-actions")).toBeNull();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "message-action-up")?.getAttribute("aria-pressed")).toBe("false");
    expect(element.shadowRoot?.querySelectorAll('[part="message-actions"]')).toHaveLength(1);
  });

  it("takes the row's text from the answer's strings", async () => {
    serve(() => reply(recorded.getDone));
    const element = mount({ "data-message-actions": "copy,feedback" });
    element.strings = {
      copy: "Kopieren",
      feedbackUp: "Gut",
      messageActions: "Aktionen",
      stop: "Halt",
    };
    part(element, "trigger")?.click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "message-action-copy")?.getAttribute("aria-label")).toBe("Kopieren");
    expect(part(element, "message-action-up")?.getAttribute("aria-label")).toBe("Gut");
    expect(part(element, "message-actions")?.getAttribute("aria-label")).toBe("Aktionen");
    expect(part(element, "stop")?.textContent).toBe("Halt");
  });
});
