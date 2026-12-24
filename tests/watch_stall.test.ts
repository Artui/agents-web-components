import type { HttpAgent } from "@ag-ui/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHttpAgent } from "../src/core/create_http_agent.js";
import { normalizeLineEndings } from "../src/core/normalize_line_endings.js";
import { StalledStreamError } from "../src/core/stalled_stream_error.js";
import { watchStall } from "../src/core/watch_stall.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** A body the test writes into, with its upstream cancel recorded. */
function source(): {
  body: ReadableStream<Uint8Array>;
  push(text: string): void;
  fail(error: unknown): void;
  end(): void;
  cancelled: ReturnType<typeof vi.fn>;
} {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancelled = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel: cancelled,
  });
  return {
    body,
    push: (text) => controller.enqueue(encoder.encode(text)),
    fail: (error) => controller.error(error),
    end: () => controller.close(),
    cancelled,
  };
}

/** Read everything the stream gives, and how it ended. */
async function drain(
  stream: ReadableStream<Uint8Array>,
): Promise<{ text: string; error: unknown }> {
  const reader = stream.getReader();
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return { text, error: undefined };
      }
      text += decoder.decode(value);
    }
  } catch (error) {
    return { text, error };
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("watchStall", () => {
  it("errors with StalledStreamError and cancels the body after the limit with no event", async () => {
    const up = source();
    const ended = drain(watchStall(up.body, 1000));
    up.push(": heartbeat\n\n");
    await vi.advanceTimersByTimeAsync(999);
    up.push(": heartbeat\n\n");
    await vi.advanceTimersByTimeAsync(1);
    const { text, error } = await ended;

    expect(error).toBeInstanceOf(StalledStreamError);
    expect((error as StalledStreamError).ms).toBe(1000);
    expect((error as Error).message).toBe("the run's stream sent no event for 1000 ms");
    expect(text).toBe(": heartbeat\n\n: heartbeat\n\n");
    expect(up.cancelled).toHaveBeenCalledTimes(1);
  });

  it("starts the limit over on each frame with a data line, its prefix split across chunks", async () => {
    const up = source();
    const ended = drain(watchStall(up.body, 1000));
    await vi.advanceTimersByTimeAsync(800);
    up.push("da");
    up.push('ta: {"type":"RUN_STARTED"}\n');
    up.push("\n");
    await vi.advanceTimersByTimeAsync(800);
    up.push('event: x\ndata: {"type":"TEXT"}\n\n');
    await vi.advanceTimersByTimeAsync(800);
    up.end();
    const { text, error } = await ended;

    expect(error).toBeUndefined();
    expect(text).toBe('data: {"type":"RUN_STARTED"}\n\nevent: x\ndata: {"type":"TEXT"}\n\n');
  });

  it("still errors with StalledStreamError when cancelling the body rejects", async () => {
    const body = new ReadableStream<Uint8Array>({
      cancel: () => Promise.reject(new Error("cancel refused")),
    });
    const ended = drain(watchStall(body, 1000));
    await vi.advanceTimersByTimeAsync(1000);

    expect((await ended).error).toBeInstanceOf(StalledStreamError);
  });

  it("does not count a comment that holds data:, nor a frame not yet ended", async () => {
    const up = source();
    const ended = drain(watchStall(up.body, 1000));
    await vi.advanceTimersByTimeAsync(500);
    up.push(": data: not an event\n\n");
    up.push(' data: indented\n\ndata: {"open":true}\n');
    await vi.advanceTimersByTimeAsync(500);
    const { error } = await ended;

    expect(error).toBeInstanceOf(StalledStreamError);
  });

  it("watches a CRLF body once it is normalized", async () => {
    const up = source();
    const ended = drain(watchStall(up.body.pipeThrough(normalizeLineEndings()), 1000));
    await vi.advanceTimersByTimeAsync(800);
    up.push('data: {"a":1}\r\n\r\n');
    await vi.advanceTimersByTimeAsync(800);
    up.end();

    expect((await ended).error).toBeUndefined();
  });

  it("passes the body's own error on as it came, an AbortError staying one", async () => {
    const up = source();
    const ended = drain(watchStall(up.body, 1000));
    const abort = new DOMException("The operation was aborted.", "AbortError");
    up.fail(abort);
    const { error } = await ended;
    await vi.advanceTimersByTimeAsync(5000);

    expect(error).toBe(abort);
    expect(up.cancelled).not.toHaveBeenCalled();
  });

  it("stops watching when its signal aborts", async () => {
    const up = source();
    const aborted = new AbortController();
    const stream = watchStall(up.body, 1000, aborted.signal);
    aborted.abort();
    await vi.advanceTimersByTimeAsync(5000);
    up.push('data: {"late":true}\n\n');
    up.end();

    expect(up.cancelled).not.toHaveBeenCalled();
    expect(await drain(stream)).toEqual({ text: 'data: {"late":true}\n\n', error: undefined });
  });

  it("watches nothing under a signal already aborted", async () => {
    const up = source();
    const aborted = new AbortController();
    aborted.abort();
    watchStall(up.body, 1000, aborted.signal);
    await vi.advanceTimersByTimeAsync(5000);

    expect(up.cancelled).not.toHaveBeenCalled();
  });

  it("stops watching, and cancels the body, when its reader cancels", async () => {
    const up = source();
    const stream = watchStall(up.body, 1000);
    await stream.cancel("done");
    await vi.advanceTimersByTimeAsync(5000);

    expect(up.cancelled).toHaveBeenCalledTimes(1);
    expect(up.cancelled).toHaveBeenCalledWith("done");
  });

  it("stops watching at the body's end", async () => {
    const up = source();
    const ended = drain(watchStall(up.body, 1000));
    up.push(": only a comment\n\n");
    up.end();
    expect(await ended).toEqual({ text: ": only a comment\n\n", error: undefined });
    await vi.advanceTimersByTimeAsync(5000);

    expect(up.cancelled).not.toHaveBeenCalled();
  });

  it("leaves no timer pending once the body has ended", async () => {
    const up = source();
    const ended = drain(watchStall(up.body, 1000));
    up.push('data: {"a":1}\n\n');
    up.end();
    await ended;

    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves no timer pending once the body has errored", async () => {
    const up = source();
    const ended = drain(watchStall(up.body, 1000));
    up.fail(new Error("reset"));
    await ended;

    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves no timer pending as soon as its reader cancels", async () => {
    const up = source();
    const stream = watchStall(up.body, 1000);
    expect(vi.getTimerCount()).toBe(1);
    await stream.cancel();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("lets go of its signal's abort listener when the limit passes", async () => {
    const aborted = new AbortController();
    const removed = vi.spyOn(aborted.signal, "removeEventListener");
    const stalled = drain(watchStall(source().body, 1000, aborted.signal));
    await vi.advanceTimersByTimeAsync(1000);
    await stalled;

    expect(removed).toHaveBeenCalledWith("abort", expect.any(Function));
  });

  it("is handed the run request's signal by the default agent, so an abort ends the watch", async () => {
    const agent = createHttpAgent({ endpoint: "/agent/", stallMs: () => 1000 }) as HttpAgent;
    const up = source();
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response(up.body, { headers: { "Content-Type": "text/event-stream" } })),
    );
    const aborted = new AbortController();
    try {
      await agent.fetch("/agent/", { method: "POST", signal: aborted.signal });
      expect(vi.getTimerCount()).toBe(1);
      aborted.abort();

      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
