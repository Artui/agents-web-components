/** A lost connection under `data-detach-runs`: the run goes on, and is drawn once it is over. */

import { describe, expect, it } from "vitest";
import recorded from "./fixtures/detached_runs.json";
import {
  mount,
  quietAgentErrors,
  settle,
  shadow,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";

useDetachedChat();

/** A run of `r1` on `t1` whose connection is lost once it has started. */
function dropped(): Response {
  const head = `data: ${JSON.stringify({ type: "RUN_STARTED", threadId: "t1", runId: "r1" })}\n\n`;
  let read = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (read) {
        controller.error(new TypeError("network error"));
      } else {
        read = true;
        controller.enqueue(new TextEncoder().encode(head));
      }
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

describe("a run whose connection is lost under data-detach-runs", () => {
  it("fails here, and is drawn once the server says it is over", async () => {
    quietAgentErrors();
    const { el, server } = mount({ "data-detach-runs": "" });
    await el.switchThread("t1");
    server.starts.push(dropped);
    await el.sendMessage("go");
    await settle();
    expect(shadow(el).querySelectorAll(".message--failed")).toHaveLength(1);

    server.running.add("t1");
    server.pages.set("t1", { ...recorded.probeRunning.body, status: "idle" });
    server.stored.set("t1", [
      { id: "u1", role: "user", content: "go" },
      { id: "a1", role: "assistant", content: "All of the answer." },
    ]);
    await el.checkRuns();
    await settle();

    expect(transcriptText(el)).toContain("All of the answer.");
    expect(shadow(el).querySelectorAll(".message--failed")).toHaveLength(0);
  });
});
