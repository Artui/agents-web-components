import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import recorded from "./fixtures/answers.json";

interface Recorded {
  readonly status: number;
  readonly content_type: string;
  readonly body: string;
}

/** django-ag-ui's `_HEARTBEAT_COMMENT` (agent/heartbeat_stream.py), sent while a run is quiet. */
const HEARTBEAT = ": django-ag-ui heartbeat\n\n";
const STARTED = { type: "RUN_STARTED", threadId: "t", runId: "r" };
const FINISHED = { type: "RUN_FINISHED", threadId: "t", runId: "r" };
const START_A = { type: "TEXT_MESSAGE_START", messageId: "a", role: "assistant" };
const KEPT = JSON.parse(recorded.getDone.body).text as string;
const SHARED_KEPT = JSON.parse(recorded.sharedGetDone.body).text as string;
const FRAMES = recorded.postRegenerate.body.split("\n\n").filter((frame) => frame !== "");

function frame(event: object): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

function said(delta: string): string {
  return frame({ type: "TEXT_MESSAGE_CONTENT", messageId: "a", delta });
}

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

/** An event stream the test writes into, open until it errors with the request's abort. */
interface Live {
  readonly response: Response;
  push(text: string): void;
}

function live(signal: AbortSignal): Live {
  const encoder = new TextEncoder();
  let push: (text: string) => void = () => undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      push = (text) => controller.enqueue(encoder.encode(text));
      signal.addEventListener("abort", () => controller.error(signal.reason));
    },
  });
  const response = new Response(body, { headers: { "Content-Type": "text/event-stream" } });
  return {
    response,
    push: (text) => push(text),
  };
}

type Route = (url: string, init: RequestInit) => Response | Promise<Response>;

let fetchMock: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>;

function serve(route: Route): void {
  fetchMock = vi.fn(async (url: string, init: RequestInit) => route(url, init));
  vi.stubGlobal("fetch", fetchMock);
}

function methods(): string[] {
  return fetchMock.mock.calls.map(([, init]) => String(init.method));
}

function posts(): unknown[] {
  return fetchMock.mock.calls
    .filter(([, init]) => init.method === "POST")
    .map(([, init]) => JSON.parse(String(init.body)));
}

/** A 404 GET, then POSTs that each open a live stream, handed to the test in order. */
function serveLive(): Live[] {
  const streams: Live[] = [];
  serve((_url, init) => {
    if (init.method !== "POST") {
      return reply(recorded.get404);
    }
    const stream = live(init.signal as AbortSignal);
    streams.push(stream);
    return stream.response;
  });
  return streams;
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

function part(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}

function shown(element: AgUiAnswer, name: string): boolean {
  const node = element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement | null;
  return node !== null && !node.hidden;
}

/** Every event the element fires, as `type:status`. */
function record(element: AgUiAnswer): string[] {
  const seen: string[] = [];
  for (const type of [
    ANSWER_LOADED_EVENT,
    ANSWER_STREAMING_EVENT,
    ANSWER_DONE_EVENT,
    ANSWER_REGENERATED_EVENT,
    ANSWER_ERROR_EVENT,
    ANSWER_STOPPED_EVENT,
  ]) {
    element.addEventListener(type, (event) => {
      const detail = (event as CustomEvent<AnswerEventDetail>).detail;
      seen.push(`${type.replace("ag-ui-answer-", "")}:${detail.status}`);
    });
  }
  return seen;
}

/** Let the streams and fetches settle; setImmediate is never faked here. */
async function tick(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("<ag-ui-answer data-stall-seconds>", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  it("fails a run that sends only heartbeats after it started, once the limit passes", async () => {
    const streams = serveLive();
    const element = mount({ "data-stall-seconds": "1" });
    const seen = record(element);
    part(element, "trigger").click();
    await tick();
    streams[0]?.push(frame(STARTED));
    await tick();
    for (let i = 0; i < 2; i += 1) {
      await vi.advanceTimersByTimeAsync(400);
      streams[0]?.push(HEARTBEAT);
      await tick();
    }
    await vi.advanceTimersByTimeAsync(199);
    await tick();
    expect(element.state).toBe("generating");
    await vi.advanceTimersByTimeAsync(1);
    await tick();
    expect(element.state).toBe("failed");
    expect(part(element, "status").textContent).toBe("Could not load the answer.");
    expect(seen).toEqual(["streaming:generating", "error:failed"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps a run that sends an event within each limit, however long it runs", async () => {
    const streams = serveLive();
    const element = mount({ "data-stall-seconds": "1" });
    part(element, "trigger").click();
    await tick();
    streams[0]?.push(frame(STARTED) + frame(START_A));
    await tick();
    for (const word of ["Event ", "42 ", "was ", "kept."]) {
      await vi.advanceTimersByTimeAsync(900);
      streams[0]?.push(said(word) + HEARTBEAT);
      await tick();
    }
    expect(element.state).toBe("generating");
    streams[0]?.push(frame(FINISHED));
    await tick();
    expect(element.state).toBe("done");
    expect(part(element, "body").textContent).toBe("Event 42 was kept.");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears its timer when stop() ends the answer", async () => {
    const streams = serveLive();
    const element = mount({ "data-stall-seconds": "1" });
    const seen = record(element);
    part(element, "trigger").click();
    await tick();
    streams[0]?.push(frame(STARTED) + frame(START_A) + said("Half"));
    await tick();
    expect(vi.getTimerCount()).toBe(1);
    element.stop();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    await tick();
    expect(element.state).toBe("stopped");
    expect(seen).toEqual(["streaming:generating", "stopped:stopped"]);
  });

  it("still fails at once on a clean end or a cut body before the run finished", async () => {
    const endings = [frame(STARTED), `${frame(STARTED)}data: {"type":"TEXT_MESS`];
    for (const ending of endings) {
      document.body.replaceChildren();
      serve((_url, init) =>
        init.method === "POST"
          ? new Response(ending, { headers: { "Content-Type": "text/event-stream" } })
          : reply(recorded.get404),
      );
      const element = mount({ "data-stall-seconds": "60" });
      part(element, "trigger").click();
      await tick();
      expect(element.state).toBe("failed");
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it("watches nothing for a limit that is absent, not a number, not positive, or beyond a timer", async () => {
    for (const value of [null, "", "soon", "0", "-5", "1e9"]) {
      document.body.replaceChildren();
      const streams = serveLive();
      const element = mount(value === null ? {} : { "data-stall-seconds": value });
      part(element, "trigger").click();
      await tick();
      streams[0]?.push(frame(STARTED));
      await tick();
      await vi.advanceTimersByTimeAsync(3_600_000);
      await tick();
      expect(element.state).toBe("generating");
      expect(vi.getTimerCount()).toBe(value === "1e9" ? 1 : 0);
      element.stop();
    }
  });

  it("watches a followed run through the run log", async () => {
    let log: Live | null = null;
    serve((url, init) => {
      if (url.includes("/events/")) {
        log = live(init.signal as AbortSignal);
        return log.response;
      }
      return reply(recorded.getRunning);
    });
    const element = mount({ "data-stall-seconds": "2" });
    part(element, "trigger").click();
    await tick();
    (log as Live | null)?.push(frame(STARTED) + HEARTBEAT);
    await tick();
    expect(element.state).toBe("generating");
    await vi.advanceTimersByTimeAsync(2000);
    await tick();
    expect(element.state).toBe("failed");
  });
});

describe("<ag-ui-answer> failed regenerate", () => {
  /** A stored answer, a regenerate that fails as `post` says, then `kept` for each later GET. */
  function serveRegenerate(post: Route, kept: Route = () => reply(recorded.getDone)): void {
    let gets = 0;
    serve((url, init) => {
      if (init.method === "POST") {
        return post(url, init);
      }
      gets += 1;
      return gets === 1 ? reply(recorded.getDone) : kept(url, init);
    });
  }

  function cut(): Response {
    const body = `${FRAMES.slice(0, 5).join("\n\n")}\n\n`;
    return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
  }

  async function regenerated(element: AgUiAnswer): Promise<string[]> {
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    const seen = record(element);
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(seen.at(-1)).toMatch(/^(error|stopped|regenerated):/));
    return seen;
  }

  it("draws the answer the server kept, with a failed-regenerate status and Regenerate", async () => {
    serveRegenerate(cut);
    const element = mount({ "data-message-actions": "copy,feedback" });
    const seen = await regenerated(element);
    expect(seen).toEqual(["streaming:generating", "error:failed"]);
    expect(element.state).toBe("failed");
    expect(KEPT).toContain("importer");
    expect(part(element, "body").textContent).toBe("Event 42 was created by the importer.");
    expect(part(element, "status").textContent).toBe("Could not regenerate the answer.");
    expect(shown(element, "regenerate")).toBe(true);
    expect(shown(element, "generate")).toBe(false);
    expect(shown(element, "stop")).toBe(false);
    expect(shown(element, "message-actions")).toBe(true);
    expect(element.messageId).toBe(JSON.parse(recorded.getDone.body).message_id);
    expect(methods()).toEqual(["GET", "POST", "GET"]);
  });

  it("regenerates the kept answer again with regenerate: true", async () => {
    let first = true;
    serveRegenerate(() => {
      if (first) {
        first = false;
        return cut();
      }
      return reply(recorded.postRegenerate);
    });
    const element = mount();
    await regenerated(element);
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(posts()).toEqual([
      { subject: "42", regenerate: true },
      { subject: "42", regenerate: true },
    ]);
    expect(part(element, "status").hidden).toBe(true);
  });

  it("draws the kept answer's footer and note, and again on a reconnect", async () => {
    serveRegenerate(cut);
    const element = mount({ "data-answer-note": "Check it." });
    const restored: boolean[] = [];
    element.renderMessageFooter = (message) => {
      restored.push(message.restored);
      return document.createElement("span");
    };
    await regenerated(element);
    expect(part(element, "answer-note").textContent).toBe("Check it.");
    element.remove();
    document.body.append(element);
    expect(part(element, "answer-note").textContent).toBe("Check it.");
    expect(restored).toEqual([true, true, true]);
  });

  it("draws no footer for a kept answer that arrives while the element is away, until it returns", async () => {
    let release: (response: Response) => void = () => undefined;
    serveRegenerate(cut, () => new Promise<Response>((resolve) => (release = resolve)));
    const element = mount({ "data-answer-note": "Check it." });
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(methods()).toEqual(["GET", "POST", "GET"]));
    element.remove();
    release(reply(recorded.getDone));
    await tick();
    expect(part(element, "body").textContent).toBe("Event 42 was created by the importer.");
    expect(part(element, "answer-note")).toBeNull();
    document.body.append(element);
    expect(part(element, "answer-note").textContent).toBe("Check it.");
  });

  it("asks again on the next open, which shows the stored answer as done", async () => {
    serveRegenerate(cut);
    const element = mount();
    await regenerated(element);
    part(element, "trigger").click();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    expect(part(element, "status").hidden).toBe(true);
    expect(part(element, "body").textContent).toContain("was created by the importer.");
  });

  it("forgets the kept answer on the next attempt and on a reset", async () => {
    let kept = 0;
    serveRegenerate(cut, () => {
      kept += 1;
      return kept === 1 ? reply(recorded.getDone) : new Response("down", { status: 500 });
    });
    const element = mount();
    await regenerated(element);
    expect(shown(element, "regenerate")).toBe(true);
    part(element, "trigger").click();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(kept).toBe(2));
    await tick();
    expect(element.state).toBe("failed");
    expect(part(element, "status").textContent).toBe("Could not load the answer.");
    expect(shown(element, "regenerate")).toBe(false);
    document.body.replaceChildren();
    serveRegenerate(cut);
    const other = mount();
    await regenerated(other);
    part(other, "trigger").click();
    other.setAttribute("version", "v2");
    expect(other.state).toBe("idle");
    expect(shown(other, "regenerate")).toBe(false);
  });

  it("draws the kept shared answer without Regenerate after the server refuses it", async () => {
    serveRegenerate(
      () => reply(recorded.sharedPost403),
      () => reply(recorded.sharedGetDone),
    );
    const element = mount();
    const seen = await regenerated(element);
    expect(seen).toEqual(["error:failed"]);
    expect(SHARED_KEPT).toContain("explained");
    expect(part(element, "body").textContent).toBe("Event 42 was explained for everyone.");
    expect(element.canRegenerate).toBe(false);
    expect(shown(element, "regenerate")).toBe(false);
    expect(part(element, "status").textContent).toBe("Could not regenerate the answer.");
  });

  it("leaves the body empty when no answer was kept: a 404, a running run, a body without text, a refused GET", async () => {
    const answers: Route[] = [
      () => reply(recorded.get404),
      () => reply(recorded.getRunning),
      () => reply(edited(recorded.getDone, { text: undefined })),
      () => Promise.reject(new TypeError("offline")),
    ];
    for (const kept of answers) {
      document.body.replaceChildren();
      serveRegenerate(cut, kept);
      const element = mount();
      const seen = await regenerated(element);
      expect(seen).toEqual(["streaming:generating", "error:failed"]);
      expect(part(element, "body").textContent).toBe("");
      expect(part(element, "status").textContent).toBe("Could not load the answer.");
      expect(shown(element, "regenerate")).toBe(false);
    }
  });

  it("fails a stalled regenerate under data-stall-seconds, then draws the kept answer", async () => {
    let regenerate: Live | null = null;
    serveRegenerate((_url, init) => {
      regenerate = live(init.signal as AbortSignal);
      return regenerate.response;
    });
    const element = mount({ "data-stall-seconds": "0.5" });
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    const seen = record(element);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    part(element, "regenerate").click();
    await tick();
    (regenerate as Live | null)?.push(`${FRAMES[0]}\n\n${HEARTBEAT}`);
    await tick();
    await vi.advanceTimersByTimeAsync(500);
    await tick();
    expect(seen).toEqual(["streaming:generating", "error:failed"]);
    expect(part(element, "status").textContent).toBe("Could not regenerate the answer.");
    expect(part(element, "body").textContent).toContain("was created by the importer.");
  });

  /** Every text the status node and the live region held, in order, from now on. */
  function watchStatus(element: AgUiAnswer): string[] {
    const node = part(element, "status");
    const texts: string[] = [];
    new MutationObserver(() => texts.push(node.hidden ? "" : (node.textContent ?? ""))).observe(
      node,
      { childList: true, characterData: true, subtree: true, attributes: true },
    );
    return texts;
  }

  it("shows no load error while the re-read after a failed regenerate is in flight", async () => {
    let release: (response: Response) => void = () => undefined;
    serveRegenerate(cut, () => new Promise<Response>((resolve) => (release = resolve)));
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    const texts = watchStatus(element);
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(methods()).toEqual(["GET", "POST", "GET"]));
    await tick();
    expect(element.state).toBe("failed");
    expect(part(element, "status").textContent).toBe("");
    expect(shown(element, "retry")).toBe(false);
    expect(part(element, "panel").getAttribute("aria-busy")).toBe("true");
    await vi.waitFor(() =>
      expect(part(element, "status").textContent).toBe("Loading the answer..."),
    );
    release(reply(recorded.getDone));
    await vi.waitFor(() => expect(shown(element, "regenerate")).toBe(true));
    expect(part(element, "status").textContent).toBe("Could not regenerate the answer.");
    expect(texts).not.toContain("Could not load the answer.");
  });

  it("shows the load error once the re-read itself fails", async () => {
    let release: (response: Response) => void = () => undefined;
    serveRegenerate(cut, () => new Promise<Response>((resolve) => (release = resolve)));
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(methods()).toEqual(["GET", "POST", "GET"]));
    await tick();
    expect(part(element, "status").textContent).toBe("");
    release(new Response("down", { status: 500 }));
    await vi.waitFor(() =>
      expect(part(element, "status").textContent).toBe("Could not load the answer."),
    );
    expect(shown(element, "status")).toBe(true);
    expect(shown(element, "regenerate")).toBe(false);
  });

  it("treats a stopped regenerate as stopped, and asks for no kept answer", async () => {
    let regenerate: Live | null = null;
    serveRegenerate((_url, init) => {
      regenerate = live(init.signal as AbortSignal);
      return regenerate.response;
    });
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    const seen = record(element);
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(regenerate).not.toBeNull());
    (regenerate as Live | null)?.push(`${FRAMES.slice(0, 3).join("\n\n")}\n\n`);
    await vi.waitFor(() => expect(part(element, "body").textContent).not.toContain("importer"));
    element.stop();
    await tick();
    expect(seen).toEqual(["streaming:generating", "stopped:stopped"]);
    expect(methods()).toEqual(["GET", "POST"]);
    expect(element.state).toBe("stopped");
  });

  it("drops the kept answer that arrives after a reset", async () => {
    let release: (response: Response) => void = () => undefined;
    serveRegenerate(cut, () => new Promise<Response>((resolve) => (release = resolve)));
    const element = mount();
    part(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    const seen = record(element);
    part(element, "regenerate").click();
    await vi.waitFor(() => expect(methods()).toEqual(["GET", "POST", "GET"]));
    element.setAttribute("version", "v2");
    release(reply(recorded.getDone));
    await tick();
    expect(seen).toEqual(["streaming:generating"]);
    expect(part(element, "status").textContent).not.toBe("Could not regenerate the answer.");
  });
});
