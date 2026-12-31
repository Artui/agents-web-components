import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

/**
 * How `AgUiClient` reads the end of a run's stream, through the element's own `HttpAgent`, so that
 * what the text callbacks are handed is what `@ag-ui/client` really hands them.
 */

defineChat();

type Event = Record<string, unknown>;

/** What becomes of the connection once the events have been read. */
type Ending = "cut" | "closed" | "held";

const STARTED = { type: "RUN_STARTED", threadId: "t1", runId: "r1" };
const FINISHED = { type: "RUN_FINISHED", threadId: "t1", runId: "r1" };
const ERRORED = { type: "RUN_ERROR", message: "boom", code: "timed_out" };
const OPENED = { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" };
const CLOSED = { type: "TEXT_MESSAGE_END", messageId: "m1" };

function delta(text: string): Event {
  return { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: text };
}

const THINKING = [
  { type: "REASONING_START", messageId: "h1" },
  { type: "REASONING_MESSAGE_START", messageId: "h1", role: "reasoning" },
];
const THOUGHT = [
  { type: "REASONING_MESSAGE_END", messageId: "h1" },
  { type: "REASONING_END", messageId: "h1" },
];

function thought(text: string): Event {
  return { type: "REASONING_MESSAGE_CONTENT", messageId: "h1", delta: text };
}

const HALF_THOUGHT = [STARTED, ...THINKING, thought("Weigh "), thought("the "), thought("options")];
const HALF = [STARTED, OPENED, delta("Half of "), delta("an answer"), delta(", and")];
const WHOLE = [STARTED, OPENED, delta("The whole "), delta("answer."), CLOSED];

function frame(): Promise<unknown> {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

/**
 * A body that gives each of `parts` once what came before is on screen, and then ends as `ending`
 * says. An abort of `signal` fails it, as it fails a real response.
 */
function body(
  parts: readonly (readonly Event[])[],
  ending: Ending,
  signal: AbortSignal | null | undefined,
): Response {
  const left = [...parts];
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener("abort", () => {
        controller.error(new DOMException("aborted", "AbortError"));
      });
    },
    async pull(controller) {
      await frame();
      await frame();
      const events = left.shift();
      if (events !== undefined) {
        const sent = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
        controller.enqueue(new TextEncoder().encode(sent));
      } else if (ending === "cut") {
        controller.error(new TypeError("network error"));
      } else if (ending === "closed") {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
}

function mount(
  parts: readonly (readonly Event[])[],
  ending: Ending,
  attrs: Record<string, string> = {},
): { el: AgUiChat; seen: RunFinishedDetail[] } {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => body(parts, ending, init?.signal)),
  );
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  const seen: RunFinishedDetail[] = [];
  el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    seen.push((event as CustomEvent<RunFinishedDetail>).detail);
  });
  document.body.append(el);
  return { el, seen };
}

function texts(el: AgUiChat, selector: string): string[] {
  return [...(el.shadowRoot?.querySelectorAll(selector) ?? [])].map(
    (node) => node.textContent?.trim() ?? "",
  );
}

const ANSWERS = ".message--assistant:not(.message--failed)";
const THOUGHTS = ".thoughts-body";
const FAILURES = ".message--failed .message-failed-text";

/** A stall watch short enough to meet in a test, and long enough for the frames before it. */
const STALL = { "data-stall-seconds": "0.3" };

async function ran(el: AgUiChat, seen: RunFinishedDetail[]): Promise<void> {
  await el.sendMessage("go");
  await vi.waitFor(() => expect(seen).toHaveLength(1));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the last delta of a cut answer", () => {
  it.each([
    ["the connection is lost", "cut", {}],
    ["the stream closes early", "closed", {}],
    ["the stream stalls", "held", STALL],
  ] as const)("is drawn once, in its place, when %s", async (_, ending, attrs) => {
    const { el, seen } = mount([HALF], ending, attrs);

    await ran(el, seen);

    expect(texts(el, ANSWERS)).toEqual(["Half of an answer, and"]);
  });

  it("is drawn when the person stops the run, and before that", async () => {
    const { el, seen } = mount([HALF], "held");

    const sent = el.sendMessage("go");
    await vi.waitFor(() => expect(texts(el, ANSWERS)).toEqual(["Half of an answer, and"]));
    await el.stop();
    await sent;
    await vi.waitFor(() => expect(seen).toHaveLength(1));

    expect(texts(el, ANSWERS)).toEqual(["Half of an answer, and"]);
  });

  it("is drawn once by an answer that ends", async () => {
    const { el, seen } = mount(
      [[STARTED, OPENED, delta("The whole ")], [delta("answer.")]],
      "held",
    );

    void el.sendMessage("go");
    await vi.waitFor(() => expect(texts(el, ANSWERS)).toEqual(["The whole answer."]));

    expect(seen).toEqual([]);
  });

  it("is not animated again once it was on screen, in word mode", async () => {
    const { el, seen } = mount(
      [
        [STARTED, OPENED, delta("hello world")],
        [CLOSED, FINISHED],
      ],
      "closed",
      { "data-text-animation": "word" },
    );

    await ran(el, seen);

    expect(texts(el, ANSWERS)).toEqual(["hello world"]);
    expect(texts(el, ".word")).toEqual([]);
  });
});

describe("the last delta of reasoning that was cut", () => {
  it.each([
    ["the connection is lost", "cut", {}],
    ["the stream closes early", "closed", {}],
    ["the stream stalls", "held", STALL],
  ] as const)("is drawn once, in its place, when %s", async (_, ending, attrs) => {
    const { el, seen } = mount([HALF_THOUGHT], ending, attrs);

    await ran(el, seen);

    expect(texts(el, THOUGHTS)).toEqual(["Weigh the options"]);
  });

  it("is drawn when the person stops the run, and before that", async () => {
    const { el, seen } = mount([HALF_THOUGHT], "held");

    const sent = el.sendMessage("go");
    await vi.waitFor(() => expect(texts(el, THOUGHTS)).toEqual(["Weigh the options"]));
    await el.stop();
    await sent;
    await vi.waitFor(() => expect(seen).toHaveLength(1));

    expect(texts(el, THOUGHTS)).toEqual(["Weigh the options"]);
  });

  it("is drawn once by reasoning that ends, with the answer after it", async () => {
    const { el, seen } = mount(
      [HALF_THOUGHT, THOUGHT, [OPENED, delta("Both."), CLOSED, FINISHED]],
      "closed",
      { "data-text-animation": "word" },
    );

    await ran(el, seen);

    expect(texts(el, THOUGHTS)).toEqual(["Weigh the options"]);
    expect(texts(el, ANSWERS)).toEqual(["Both."]);
  });
});

describe("a stream that closes without ending the run", () => {
  it("carries the code of a lost connection, under its own words", async () => {
    const { el, seen } = mount([HALF], "closed");

    await ran(el, seen);

    expect(texts(el, FAILURES)).toEqual([DEFAULT_UI_STRINGS.connectionLost]);
    expect(seen[0]?.error).toEqual({ message: "Connection lost", code: "disconnected" });
  });

  it("keeps the host's connectionLost", async () => {
    const { el, seen } = mount([HALF], "closed", {
      "data-strings": '{"connectionLost":"Weg.","runErrorDisconnected":"Verbindung weg."}',
    });

    await ran(el, seen);

    expect(texts(el, FAILURES)).toEqual(["Weg."]);
    expect(seen[0]?.error).toEqual({ message: "Weg.", code: "disconnected" });
  });

  it("says so of a run the stream had gone on to", async () => {
    const next = { ...STARTED, runId: "r2" };
    const { el, seen } = mount(
      [
        [STARTED, FINISHED],
        [next, OPENED, delta("Half")],
      ],
      "closed",
    );

    await ran(el, seen);

    expect(texts(el, FAILURES)).toEqual([DEFAULT_UI_STRINGS.connectionLost]);
    expect(seen[0]?.error).toEqual({ message: "Connection lost", code: "disconnected" });
  });
});

describe("a connection that fails after the run ended", () => {
  it.each([
    ["is lost", "cut", {}],
    ["goes silent", "held", STALL],
  ] as const)("leaves a finished run finished when it %s", async (_, ending, attrs) => {
    const { el, seen } = mount([[...WHOLE, FINISHED]], ending, attrs);

    await ran(el, seen);

    expect(texts(el, ANSWERS)).toEqual(["The whole answer."]);
    expect(texts(el, FAILURES)).toEqual([]);
    expect(seen.map((detail) => detail.error)).toEqual([undefined]);
    expect(seen[0]?.outcome).toBe("completed");
  });

  it.each([
    ["is lost", "cut", {}],
    ["goes silent", "held", STALL],
  ] as const)("adds no second failure to a RUN_ERROR when it %s", async (_, ending, attrs) => {
    const { el, seen } = mount([[...WHOLE, ERRORED]], ending, attrs);

    await ran(el, seen);

    expect(texts(el, FAILURES)).toEqual([DEFAULT_UI_STRINGS.runErrorTimedOut]);
    expect(seen.map((detail) => detail.error)).toEqual([{ message: "boom", code: "timed_out" }]);
  });

  it("still reports another kind of failure", async () => {
    // A frame the protocol refuses once the run is over, which is no loss of the connection.
    const { el, seen } = mount([[...WHOLE, FINISHED, CLOSED]], "closed");

    await ran(el, seen);

    expect(seen[0]?.outcome).toBe("failed");
    expect(seen[0]?.error?.message).toContain("The run has already finished");
    expect(seen[0]?.error?.code).toBeUndefined();
  });

  it("still says so of a run the stream had gone on to", async () => {
    const next = { ...STARTED, runId: "r2" };
    const { el, seen } = mount(
      [
        [STARTED, FINISHED],
        [next, OPENED, delta("Half")],
      ],
      "cut",
    );

    await ran(el, seen);

    expect(seen[0]?.error).toEqual({ message: "network error", code: "disconnected" });
  });
});
