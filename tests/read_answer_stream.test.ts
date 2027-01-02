import { afterEach, describe, expect, it, vi } from "vitest";
import { readAnswerStream } from "../src/answer/read_answer_stream.js";
import recorded from "./fixtures/answers.json";
import ended from "./fixtures/cancelled_outcome_answer.json";

function sse(events: readonly object[]): () => Promise<Response> {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return async () => new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

const STARTED = { type: "RUN_STARTED", threadId: "t", runId: "r" };
const FINISHED = { type: "RUN_FINISHED", threadId: "t", runId: "r" };
const START_A = { type: "TEXT_MESSAGE_START", messageId: "a", role: "assistant" };
const END_A = { type: "TEXT_MESSAGE_END", messageId: "a" };

function said(delta: string): object {
  return { type: "TEXT_MESSAGE_CONTENT", messageId: "a", delta };
}

function frame(event: object, eol = "\n"): string {
  return `data: ${JSON.stringify(event)}${eol}${eol}`;
}

function chunked(
  parts: readonly (string | Uint8Array)[],
  contentType = "text/event-stream",
): () => Promise<Response> {
  const encoder = new TextEncoder();
  return async () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const part of parts) {
            controller.enqueue(typeof part === "string" ? encoder.encode(part) : part);
          }
          controller.close();
        },
      }),
      { headers: { "Content-Type": contentType } },
    );
}

/** django-ag-ui's `_HEARTBEAT_COMMENT` (agent/heartbeat_stream.py), sent while a run is quiet. */
const HEARTBEAT = ": django-ag-ui heartbeat\n\n";

/** A stream the test writes into, and closes or breaks itself. */
interface Live {
  readonly response: () => Promise<Response>;
  push(text: string): void;
  close(): void;
  fail(error: Error): void;
}

function open(): Live {
  const encoder = new TextEncoder();
  let source: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      source = controller;
    },
  });
  const reply = new Response(body, { headers: { "Content-Type": "text/event-stream" } });
  return {
    response: async () => reply,
    push: (text) => source?.enqueue(encoder.encode(text)),
    close: () => source?.close(),
    fail: (error) => source?.error(error),
  };
}

async function read(response: () => Promise<Response>): Promise<{ text: string; seen: string[] }> {
  const seen: string[] = [];
  const { text } = await readAnswerStream(response, (partial) => seen.push(partial));
  return { text, seen };
}

describe("readAnswerStream", () => {
  it("resolves the last assistant message of a recorded run, reporting it as it grows", async () => {
    const seen: string[] = [];
    const body = recorded.postStream.body;
    const { text } = await readAnswerStream(
      async () => new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
      (partial) => seen.push(partial),
    );
    expect(text).toBe("**Event 42** was *created* by the importer.");
    expect(seen[0]).toBe("**Event ");
    expect(seen.at(-1)).toBe(text);
  });

  it("skips text that is not the assistant's", async () => {
    const { text } = await readAnswerStream(
      sse([
        STARTED,
        { type: "TEXT_MESSAGE_START", messageId: "u", role: "user" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "u", delta: "asked" },
        { type: "TEXT_MESSAGE_END", messageId: "u" },
        { type: "TEXT_MESSAGE_START", messageId: "a", role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "a", delta: "answered" },
        { type: "TEXT_MESSAGE_END", messageId: "a" },
        { type: "RUN_FINISHED", threadId: "t", runId: "r" },
      ]),
      () => undefined,
    );
    expect(text).toBe("answered");
  });

  it("never takes a user message that follows the assistant's for the answer", async () => {
    const seen: string[] = [];
    const { text } = await readAnswerStream(
      sse([
        STARTED,
        { type: "TEXT_MESSAGE_START", messageId: "a", role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "a", delta: "answered" },
        { type: "TEXT_MESSAGE_END", messageId: "a" },
        { type: "TEXT_MESSAGE_START", messageId: "u", role: "user" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: "u", delta: "asked" },
        { type: "TEXT_MESSAGE_END", messageId: "u" },
        { type: "RUN_FINISHED", threadId: "t", runId: "r" },
      ]),
      (partial) => seen.push(partial),
    );
    expect(text).toBe("answered");
    expect(seen).toEqual(["answered"]);
  });

  it("rejects a stream that ends before its run finished", async () => {
    await expect(
      readAnswerStream(
        sse([
          STARTED,
          { type: "TEXT_MESSAGE_START", messageId: "a", role: "assistant" },
          { type: "TEXT_MESSAGE_CONTENT", messageId: "a", delta: "half" },
        ]),
        () => undefined,
      ),
    ).rejects.toThrow("ended before its run finished");
  });

  it("rejects when the request fails", async () => {
    await expect(
      readAnswerStream(
        () => Promise.reject(new TypeError("offline")),
        () => undefined,
      ),
    ).rejects.toThrow("offline");
  });

  it("rejects with a run's error", async () => {
    await expect(
      readAnswerStream(
        sse([STARTED, { type: "RUN_ERROR", message: "the model is down" }]),
        () => undefined,
      ),
    ).rejects.toThrow("the model is down");
  });

  it("draws content that arrives before its message started", async () => {
    const { text, seen } = await read(
      sse([STARTED, said("early"), START_A, said(" late"), END_A, FINISHED]),
    );
    expect(text).toBe("early late");
    expect(seen).toEqual(["early", "early late"]);
  });

  it("stops at a run's error, drawing nothing sent after it", async () => {
    const seen: string[] = [];
    await expect(
      readAnswerStream(
        sse([
          STARTED,
          START_A,
          said("half"),
          { type: "RUN_ERROR", message: "down" },
          said(" more"),
        ]),
        (partial) => seen.push(partial),
      ),
    ).rejects.toThrow("down");
    expect(seen).toEqual(["half"]);
  });

  it("reads nothing sent after the run finished", async () => {
    const { text, seen } = await read(
      chunked([
        frame(STARTED),
        frame(START_A),
        frame(said("done")),
        frame(END_A),
        frame(FINISHED),
        frame(said(" again")),
        "data: not json\n\n",
      ]),
    );
    expect(text).toBe("done");
    expect(seen).toEqual(["done"]);
  });

  it("rejects an HTTP error with its status and its JSON body, re-serialised", async () => {
    await expect(
      read(
        async () =>
          new Response('{ "detail": "the model is down" }', {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    ).rejects.toThrow(/^HTTP 500: \{"detail":"the model is down"\}$/);
  });

  it("rejects an HTTP error with its text body as sent", async () => {
    await expect(
      read(
        async () =>
          new Response("{ not json", {
            status: 502,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    ).rejects.toThrow(/^HTTP 502: \{ not json$/);
    await expect(read(async () => new Response("not here", { status: 404 }))).rejects.toThrow(
      /^HTTP 404: not here$/,
    );
    await expect(read(async () => new Response(null, { status: 403 }))).rejects.toThrow(
      /^HTTP 403: $/,
    );
  });

  it("reports a non-JSON error body verbatim, even when it looks like JSON", async () => {
    await expect(
      read(
        async () =>
          new Response('{"a": 1}', { status: 400, headers: { "Content-Type": "text/plain" } }),
      ),
    ).rejects.toThrow(/^HTTP 400: \{"a": 1\}$/);
  });

  it("gives the answer when its run finishes, and says when the response has closed", async () => {
    const live = open();
    const reading = readAnswerStream(live.response, () => undefined);
    live.push(frame(STARTED) + frame(START_A) + frame(said("whole")) + frame(FINISHED));
    const { text, closed } = await reading;
    expect(text).toBe("whole");
    let ended = false;
    void closed.then(() => {
      ended = true;
    });
    live.push(HEARTBEAT);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ended).toBe(false);
    live.close();
    await closed;
  });

  it("cancels the body's source when the run failed", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frame({ type: "RUN_ERROR", message: "down" })));
      },
      cancel,
    });
    await expect(read(async () => new Response(body))).rejects.toThrow("down");
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("keeps a finished answer when the connection breaks after it", async () => {
    const live = open();
    const reading = readAnswerStream(live.response, () => undefined);
    live.push(frame(STARTED) + frame(START_A) + frame(said("whole")) + frame(FINISHED));
    const { text, closed } = await reading;
    expect(text).toBe("whole");
    live.fail(new TypeError("network error"));
    await expect(closed).resolves.toBeUndefined();
  });

  it("rejects a recorded run that finished with a cancelled outcome", async () => {
    expect(ended.cancelledFollow.body).toContain('"outcome":{"type":"cancelled"}');
    await expect(read(chunked([ended.cancelledFollow.body]))).rejects.toThrow("cancelled");
  });

  it("rejects a cancelled run only once its response has closed", async () => {
    const live = open();
    const rejected = vi.fn();
    const reading = readAnswerStream(live.response, () => undefined);
    reading.catch(rejected);
    live.push(ended.cancelledStream.body);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(rejected).not.toHaveBeenCalled();
    live.close();
    await expect(reading).rejects.toThrow("cancelled");
  });

  it("bounds the wait for a cancelled run's close by stallMs", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const live = open();
    const reading = readAnswerStream(live.response, () => undefined, undefined, {
      stallMs: 60_000,
    });
    const refused = expect(reading).rejects.toThrow("cancelled");
    live.push(ended.cancelledStream.body);
    await vi.advanceTimersByTimeAsync(60_000);
    await refused;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("takes a run that finished with another outcome as whole", async () => {
    const finished = { ...FINISHED, outcome: { type: "success" } };
    const { text } = await read(sse([STARTED, START_A, said("whole"), finished]));
    expect(text).toBe("whole");
  });

  it("rejects an aborted request, before or during the response", async () => {
    const aborted = () => new DOMException("The operation was aborted.", "AbortError");
    await expect(read(() => Promise.reject(aborted()))).rejects.toThrow(
      "The operation was aborted.",
    );
    const encoder = new TextEncoder();
    await expect(
      read(
        async () =>
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(encoder.encode(frame(STARTED)));
                queueMicrotask(() => controller.error(aborted()));
              },
            }),
            { headers: { "Content-Type": "text/event-stream" } },
          ),
      ),
    ).rejects.toThrow("The operation was aborted.");
  });

  it("ignores event names, ids, retries and comment lines", async () => {
    const { text, seen } = await read(
      chunked([
        `: connected\nevent: message\n${frame(STARTED)}`,
        `id: 3\nretry: 1000\n${frame(START_A)}`,
        `: keep-alive\n\n`,
        `event: message\n${frame(said("kept"))}${frame(END_A)}${frame(FINISHED)}`,
      ]),
    );
    expect(text).toBe("kept");
    expect(seen).toEqual(["kept"]);
  });

  it("joins an event's data lines", async () => {
    const { text } = await read(
      chunked([
        frame(STARTED),
        frame(START_A),
        'data: {"type":"TEXT_MESSAGE_CONTENT",\ndata: "messageId":"a","delta":"joined"}\n\n',
        frame(END_A),
        frame(FINISHED),
      ]),
    );
    expect(text).toBe("joined");
  });

  it("reads an event split across network chunks, inside a character too", async () => {
    const tail = new TextEncoder().encode(
      `${frame(said("caf\u00e9"))}${frame(END_A)}${frame(FINISHED)}`,
    );
    const cut = tail.indexOf(0xc3) + 1;
    const { text } = await read(
      chunked([
        frame(STARTED).slice(0, 20),
        `${frame(STARTED).slice(20)}${frame(START_A)}`,
        tail.slice(0, cut),
        tail.slice(cut),
      ]),
    );
    expect(text).toBe("caf\u00e9");
  });

  it("reads CRLF and CR line endings, a CRLF split across chunks too", async () => {
    const events = [STARTED, START_A, said("lines"), END_A, FINISHED];
    for (const eol of ["\r\n", "\r"]) {
      const { text } = await read(chunked(events.map((event) => frame(event, eol))));
      expect(text).toBe("lines");
    }
    const split =
      'data: {"type":"TEXT_MESSAGE_CONTENT",\r\ndata: "messageId":"a","delta":"!"}\r\n\r\n';
    const cut = split.indexOf("\r\n") + 1;
    const { text } = await read(
      chunked([
        ...events.slice(0, 3).map((event) => frame(event, "\r\n")),
        split.slice(0, cut),
        split.slice(cut),
        ...events.slice(3).map((event) => frame(event, "\r\n")),
      ]),
    );
    expect(text).toBe("lines!");
  });

  it("reads a last event that has no blank line after it", async () => {
    const { text } = await read(
      chunked([
        frame(STARTED),
        frame(START_A),
        frame(said("last")),
        frame(END_A),
        `data: ${JSON.stringify(FINISHED)}\n`,
      ]),
    );
    expect(text).toBe("last");
  });

  it("reads a data field with no space after its colon", async () => {
    const events = [STARTED, START_A, said("tight"), END_A, FINISHED];
    const { text } = await read(
      chunked(events.map((event) => `data:${JSON.stringify(event)}\n\n`)),
    );
    expect(text).toBe("tight");
  });

  it("reads a last event cut off before its line ends", async () => {
    const { text } = await read(
      chunked([
        frame(STARTED),
        frame(START_A),
        frame(said("cut")),
        frame(END_A),
        `data: ${JSON.stringify(FINISHED)}`,
      ]),
    );
    expect(text).toBe("cut");
  });

  it("rejects a successful response with no body", async () => {
    await expect(read(async () => new Response(null, { status: 200 }))).rejects.toThrow(
      "the answer's response has no body",
    );
  });

  it("rejects a stream that ends inside an event", async () => {
    await expect(
      read(chunked([frame(STARTED), frame(START_A), 'data: {"type":"TEXT_MESS'])),
    ).rejects.toThrow(SyntaxError);
  });
});

describe("readAnswerStream with stallMs", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects a stream that sends only comments for stallMs, its heartbeats included", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const stream = open();
    const reading = readAnswerStream(stream.response, () => undefined, undefined, {
      stallMs: 1000,
    });
    const failure = expect(reading).rejects.toThrow("sent no event for 1000 ms");
    stream.push(frame(STARTED));
    for (let i = 0; i < 3; i += 1) {
      await vi.advanceTimersByTimeAsync(300);
      stream.push(HEARTBEAT);
    }
    await vi.advanceTimersByTimeAsync(100);
    await failure;
  });

  it("starts the limit over at each event", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const stream = open();
    const reading = readAnswerStream(stream.response, () => undefined, undefined, {
      stallMs: 1000,
    });
    stream.push(frame(STARTED) + frame(START_A));
    for (const word of ["a", "b", "c"]) {
      await vi.advanceTimersByTimeAsync(999);
      stream.push(frame(said(word)));
    }
    await vi.advanceTimersByTimeAsync(999);
    stream.push(frame(FINISHED));
    await expect(reading).resolves.toMatchObject({ text: "abc" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the limit's timer when the signal aborts", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const stream = open();
    const abort = new AbortController();
    const reading = readAnswerStream(stream.response, () => undefined, undefined, {
      stallMs: 1000,
      signal: abort.signal,
    });
    stream.push(frame(STARTED));
    await vi.advanceTimersByTimeAsync(10);
    expect(vi.getTimerCount()).toBe(1);
    abort.abort();
    expect(vi.getTimerCount()).toBe(0);
    stream.push(frame(FINISHED));
    await expect(reading).resolves.toMatchObject({ text: "" });
  });

  it("still rejects at once on a clean end or a cut body before the run finished", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const options = { stallMs: 60_000 };
    await expect(
      readAnswerStream(sse([STARTED, START_A]), () => undefined, undefined, options),
    ).rejects.toThrow("ended before its run finished");
    await expect(
      readAnswerStream(
        chunked([frame(STARTED), 'data: {"type":"TEXT_MESS']),
        () => undefined,
        undefined,
        options,
      ),
    ).rejects.toThrow(SyntaxError);
    expect(vi.getTimerCount()).toBe(0);
  });
});
