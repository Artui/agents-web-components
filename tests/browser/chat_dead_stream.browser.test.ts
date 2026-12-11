import { afterEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, RUN_FINISHED_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { RunFinishedDetail } from "../../src/core/events/run_finished_detail.js";

/**
 * The stall watch in a real engine: the body it wraps is a native stream piped
 * through the line-ending transform and handed back in a new `Response`, which
 * `@ag-ui/client` reads, so the stall's error has to cross every native seam.
 */

const LIMIT_MS = 150;
const STARTED = 'data: {"type":"RUN_STARTED","threadId":"t1","runId":"r1"}\r\n\r\n';

defineChat();

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A run POST answered with RUN_STARTED, then a CRLF heartbeat every 30 ms. */
function heartbeats(init: RequestInit | undefined): Response {
  const encoder = new TextEncoder();
  let beat: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(STARTED));
      beat = setInterval(() => controller.enqueue(encoder.encode(": heartbeat\r\n\r\n")), 30);
      init?.signal?.addEventListener("abort", () => {
        clearInterval(beat);
        controller.error(new DOMException("The operation was aborted.", "AbortError"));
      });
    },
    cancel() {
      clearInterval(beat);
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

function mount(): { el: AgUiChat; seen: RunFinishedDetail[] } {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => heartbeats(init)),
  );
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-stall-seconds", String(LIMIT_MS / 1000));
  const seen: RunFinishedDetail[] = [];
  el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    seen.push((event as CustomEvent<RunFinishedDetail>).detail);
  });
  document.body.appendChild(el);
  return { el, seen };
}

describe("data-stall-seconds in a real engine", () => {
  it("fails a heartbeat-only run with the code stalled", async () => {
    const { el, seen } = mount();
    void el.sendMessage("Hello");
    await vi.waitFor(() => expect(seen).toHaveLength(1), { timeout: 3000 });

    expect(seen[0]?.outcome).toBe("failed");
    expect(seen[0]?.error?.code).toBe("stalled");
    expect(el.running).toBe(false);
  });

  it("reports a Stop before the limit as stopped", async () => {
    const { el, seen } = mount();
    void el.sendMessage("Hello");
    await new Promise((resolve) => setTimeout(resolve, LIMIT_MS / 3));
    await el.stop();
    await new Promise((resolve) => setTimeout(resolve, LIMIT_MS * 3));

    expect(seen.map((detail) => detail.outcome)).toEqual(["stopped"]);
  });
});
