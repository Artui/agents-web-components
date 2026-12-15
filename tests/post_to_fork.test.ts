import { HttpAgent } from "@ag-ui/client";
import type { Message } from "@ag-ui/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DetachedHttpAgent } from "../src/core/detached_http_agent.js";
import { postToFork } from "../src/ui/history/post_to_fork.js";

const OWN: Message[] = [
  { id: "u1", role: "user", content: "instead" },
  { id: "a1", role: "assistant", content: "half an ans" },
];

function sse(events: readonly object[]): Response {
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

const RUN = [
  { type: "RUN_STARTED", threadId: "t", runId: "r" },
  { type: "RUN_FINISHED", threadId: "t", runId: "r" },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("postToFork", () => {
  it("posts the turns alone, and drops the answers once the run starts", async () => {
    const fetched = vi.fn(async (_url: string, _init: RequestInit) => sse(RUN));
    vi.stubGlobal("fetch", fetched);
    const agent = new HttpAgent({ url: "/fork/r/", threadId: "t", initialMessages: OWN });
    postToFork(agent, "/fork/r/", "unreachable");
    await agent.runAgent();
    expect(JSON.parse(String(fetched.mock.calls[0]?.[1].body)).messages).toEqual([OWN[0]]);
    expect(agent.messages).toEqual([OWN[0]]);
  });

  it("keeps them when the run is refused, and through a run joined after", async () => {
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) =>
      init.method === "POST" ? new Response("{}", { status: 409 }) : sse(RUN),
    );
    const agent = new DetachedHttpAgent({
      url: "/fork/r/",
      threadId: "t",
      eventsUrl: "/threads/t/events/",
      initialMessages: OWN,
    });
    postToFork(agent, "/fork/r/", "unreachable");
    await expect(agent.runAgent()).rejects.toThrow("409");
    expect(agent.messages).toEqual(OWN);
    await agent.connectAgent();
    expect(agent.messages).toEqual(OWN);
  });

  it("sends nothing with no endpoint to ask", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const agent = new HttpAgent({ url: "", threadId: "t", initialMessages: OWN });
    postToFork(agent, "", "unreachable");
    await expect(agent.runAgent()).rejects.toThrow("unreachable");
    expect(fetched).not.toHaveBeenCalled();
  });
});
