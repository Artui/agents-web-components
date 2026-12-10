import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";

const fetchMock = vi.fn();
const URL_ = "https://x/agent/threads/";
const DATA = JSON.stringify({
  threads: [
    {
      thread_id: "t1",
      title: "one",
      updated_at: "2026-01-01T00:00:05+00:00",
      preview: "",
      status: "idle",
      last_read_at: null,
    },
  ],
});

function stream(chunks: readonly string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

describe("a threads watch stream's line endings", () => {
  beforeEach(() => {
    sessionStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    // The first pair is cut in two: read as two line ends, it would part the id from its data.
    ["CRLF", ['id: "e1"\r', `\ndata: ${DATA}\r\n\r`, "\n"]],
    ["lone CR", [`id: "e1"\rdata: ${DATA}\r\r`]],
  ])("dispatches a %s frame, id and all", async (_name, chunks) => {
    fetchMock.mockResolvedValueOnce(stream(chunks)).mockReturnValue(new Promise(() => undefined));
    const got: string[][] = [];
    const stop = new RemoteConversationStore(URL_).watchThreads(
      (threads) => got.push(threads.map((t) => t.threadId)),
      "stream",
    );
    await vi.advanceTimersByTimeAsync(5000);
    stop();

    expect(got).toEqual([["t1"]]);
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get("Last-Event-ID")).toBe('"e1"');
  });
});
