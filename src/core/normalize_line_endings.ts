const CR = 13;
const LF = 10;

/**
 * A stream rewriting an SSE body's CRLF and lone CR line endings to LF, all
 * three being valid to the spec and only LF to the parsers behind this.
 *
 * Bytes rather than text: neither byte occurs inside a multibyte UTF-8
 * character. A CR is passed on as LF at once, and the LF of a pair is dropped
 * when it arrives, so a frame ending in CR does not wait for the next chunk.
 */
export function normalizeLineEndings(): TransformStream<Uint8Array, Uint8Array> {
  let afterCr = false;
  return new TransformStream({
    transform(chunk, controller) {
      const out = new Uint8Array(chunk.length);
      let length = 0;
      for (const byte of chunk) {
        if (!(afterCr && byte === LF)) {
          out[length++] = byte === CR ? LF : byte;
        }
        afterCr = byte === CR;
      }
      controller.enqueue(out.subarray(0, length));
    },
  });
}
