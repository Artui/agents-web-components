const LF = 10;
const DATA = new TextEncoder().encode("data:");

/** The error a run's stream ends with when it sent no event for its limit. */
export class StalledStreamError extends Error {
  constructor(readonly ms: number) {
    super(`the run's stream sent no event for ${ms} ms`);
    this.name = "StalledStreamError";
  }
}

/**
 * An LF-only SSE body that errors with {@link StalledStreamError}, and cancels
 * the body under it, when `ms` pass with no event: a frame holding a `data:`
 * line. Comments, heartbeats among them, never start the limit over.
 *
 * Pulled rather than a `TransformStream`, so a downstream cancel reaches the
 * timer. Every ending clears it: the body's end or error (passed on as it came,
 * so an `AbortError` stays one), a downstream cancel, and `signal`'s abort.
 */
export function watchStall(
  body: ReadableStream<Uint8Array>,
  ms: number,
  signal?: AbortSignal | null,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stalled = false;
  // Bytes of "data:" matched at the start of the current line; -1 once it cannot match.
  let matched = 0;
  let lineEmpty = true;
  let frameHasData = false;
  const unwatch = (): void => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", unwatch);
  };
  const scan = (chunk: Uint8Array): boolean => {
    let event = false;
    for (const byte of chunk) {
      if (byte === LF) {
        if (lineEmpty && frameHasData) {
          event = true;
        }
        if (lineEmpty) {
          frameHasData = false;
        }
        lineEmpty = true;
        matched = 0;
        continue;
      }
      lineEmpty = false;
      if (matched >= 0 && matched < DATA.length) {
        matched = byte === DATA[matched] ? matched + 1 : -1;
        frameHasData ||= matched === DATA.length;
      }
    }
    return event;
  };
  let out!: ReadableStreamDefaultController<Uint8Array>;
  const watch = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      stalled = true;
      unwatch();
      out.error(new StalledStreamError(ms));
      reader.cancel().catch(() => undefined);
    }, ms);
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      out = controller;
      if (signal?.aborted !== true) {
        signal?.addEventListener("abort", unwatch);
        watch();
      }
    },
    async pull(controller) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (error) {
        unwatch();
        controller.error(error);
        return;
      }
      if (stalled) {
        return;
      }
      if (chunk.done) {
        unwatch();
        controller.close();
        return;
      }
      if (scan(chunk.value)) {
        watch();
      }
      controller.enqueue(chunk.value);
    },
    cancel(reason) {
      unwatch();
      return reader.cancel(reason);
    },
  });
}
