import { describe, expect, it } from "vitest";
import { normalizeLineEndings } from "../src/core/normalize_line_endings.js";

async function normalized(chunks: readonly string[]): Promise<string> {
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(source.pipeThrough(normalizeLineEndings())).text();
}

describe("normalizeLineEndings", () => {
  it.each([
    ["LF, untouched", ["a\n\nb\n"], "a\n\nb\n"],
    ["CRLF", ["a\r\n\r\nb\r\n"], "a\n\nb\n"],
    ["lone CR", ["a\r\rb\r"], "a\n\nb\n"],
    ["a pair split across chunks", ["a\r", "\nb"], "a\nb"],
    ["a pair's LF as a chunk of its own", ["a\r", "\n", "\nb"], "a\n\nb"],
    ["a CR ending a chunk with no LF after", ["a\r", "b"], "a\nb"],
    ["a CR ending the stream", ["a\r"], "a\n"],
    ["multibyte characters beside a CR", ["é\r\n€\r😀"], "é\n€\n😀"],
  ])("rewrites %s", async (_name, chunks, expected) => {
    expect(await normalized(chunks)).toBe(expected);
  });
});
