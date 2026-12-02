import { describe, expect, it } from "vitest";
import { readAnswerStream } from "../src/answer/read_answer_stream.js";
import recorded from "./fixtures/answers.json";

function sse(events: readonly object[]): () => Promise<Response> {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return async () => new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

const STARTED = { type: "RUN_STARTED", threadId: "t", runId: "r" };

describe("readAnswerStream", () => {
  it("resolves the last assistant message of a recorded run, reporting it as it grows", async () => {
    const seen: string[] = [];
    const body = recorded.postStream.body;
    const text = await readAnswerStream(
      async () => new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
      (partial) => seen.push(partial),
    );
    expect(text).toBe("**Event 42** was *created* by the importer.");
    expect(seen[0]).toBe("**Event ");
    expect(seen.at(-1)).toBe(text);
  });

  it("skips text that is not the assistant's", async () => {
    const text = await readAnswerStream(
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
    const text = await readAnswerStream(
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
});
