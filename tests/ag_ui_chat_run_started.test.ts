/** The page hears a run start, once, and every start is followed by one end with the same ids. */

import { describe, expect, it, vi } from "vitest";
import { RUN_FINISHED_EVENT, RUN_STARTED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import type { RunStartedDetail } from "../src/core/events/run_started_detail.js";
import recorded from "./fixtures/detached_runs.json";
import resumed from "./fixtures/resumed_run.json";
import { emailButton, parkedAgain, stand } from "./helpers/detached_approvals.js";
import {
  mount,
  quietAgentErrors,
  releaseWait,
  settle,
  shadow,
  startLiveRun,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import { finishedRun, json, live, type Server, sse } from "./helpers/detached_server.js";
import { approveButton, check, listRow } from "./helpers/detached_threads.js";

useDetachedChat();

/** Every start and end the page hears, in order, as `start t1/r1` and `completed t1/r1`. */
function journal(el: AgUiChat): string[] {
  const heard: string[] = [];
  el.addEventListener(RUN_STARTED_EVENT, (event) => {
    const { threadId, runId } = (event as CustomEvent<RunStartedDetail>).detail;
    heard.push(`start ${threadId}/${runId}`);
  });
  el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    const { detail } = event as CustomEvent<RunFinishedDetail>;
    const runId = "runId" in detail ? detail.runId : "none";
    heard.push(`${detail.outcome} ${detail.threadId}/${runId}`);
  });
  return heard;
}

async function onThread(
  threadId: string,
  attrs?: Record<string, string>,
): Promise<{ el: AgUiChat; server: Server; heard: string[] }> {
  const { el, server } = mount(attrs);
  await settle();
  await el.switchThread(threadId);
  await settle();
  return { el, server, heard: journal(el) };
}

/** Enter in the composer, which queues the message while a run goes on: Send is Stop then. */
function queues(el: AgUiChat, text: string): void {
  const input = shadow(el).querySelector("textarea") as HTMLTextAreaElement;
  input.value = text;
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}

const HEAD = finishedRun("r1", "Well", "t1").split("data: ", 2).join("data: ");

describe("a run the chat starts", () => {
  it("is told before anything of its answer, with the server's id, and bubbles to the page", async () => {
    const { el, server } = await onThread("t1", {});
    const seen: { detail: RunStartedDetail; text: string }[] = [];
    const listener = (event: Event): void => {
      const { detail } = event as CustomEvent<RunStartedDetail>;
      seen.push({ detail, text: transcriptText(el) });
    };
    document.addEventListener(RUN_STARTED_EVENT, listener);
    server.starts.push(() => sse(finishedRun("r1", "All done")));
    await el.sendMessage("Go");
    await settle();
    document.removeEventListener(RUN_STARTED_EVENT, listener);

    expect(seen.map(({ detail }) => detail)).toEqual([{ threadId: "t1", runId: "r1" }]);
    expect(seen[0]?.text).toContain("Go");
    expect(seen[0]?.text).not.toContain("All done");
    expect(transcriptText(el)).toContain("All done");
  });

  it("is told while the chat is collapsed", async () => {
    const { el, server, heard } = await onThread("t1", {});
    el.collapsed = true;
    server.starts.push(() => sse(finishedRun("r1", "All done")));
    await el.sendMessage("Go");
    await settle();

    expect(el.collapsed).toBe(true);
    expect(heard).toEqual(["start t1/r1", "completed t1/r1"]);
  });

  it("is told once when a page tool has it go on in a second run", async () => {
    const { el, server, heard } = await onThread("t1", {});
    el.registerTool({
      name: "scroll_to",
      description: "Scroll.",
      parameters: { type: "object" },
      handler: () => "scrolled",
    });
    server.starts.push(
      () =>
        sse(
          [
            { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
            { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "scroll_to" },
            { type: "TOOL_CALL_ARGS", toolCallId: "c1", delta: "{}" },
            { type: "TOOL_CALL_END", toolCallId: "c1" },
            { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
          ]
            .map((event) => `data: ${JSON.stringify(event)}\n\n`)
            .join(""),
        ),
      () => sse(finishedRun("r2", "There")),
    );
    await el.sendMessage("Scroll");
    await settle();

    expect(transcriptText(el)).toContain("There");
    expect(heard).toEqual(["start t1/r1", "completed t1/r1"]);
  });

  it("is told for a Retry", async () => {
    const { el, server, heard } = await onThread("t1", {});
    server.starts.push(
      () => sse(finishedRun("r1", "First")),
      () => sse(finishedRun("r2", "Second")),
    );
    await el.sendMessage("Go");
    await settle();
    shadow(el).querySelector<HTMLButtonElement>(".message-action--retry")?.click();
    await settle();

    expect(heard).toEqual(["start t1/r1", "completed t1/r1", "start t1/r2", "completed t1/r2"]);
  });

  it("is told for a queued message that goes out the moment another run ends", async () => {
    const { el, server, heard } = await onThread("t1", {});
    let first: ReturnType<typeof live> | undefined;
    server.starts.push(
      (init) => {
        first = live(init, HEAD);
        return first.response;
      },
      () => sse(finishedRun("r2", "Second")),
    );
    void el.sendMessage("One");
    await settle();
    queues(el, "Two");
    await settle();
    expect(heard).toEqual(["start t1/r1"]);
    first?.push(
      `data: ${JSON.stringify({ type: "RUN_FINISHED", threadId: "t1", runId: "r1" })}\n\n`,
    );
    first?.end();
    await settle();

    expect(heard).toEqual(["start t1/r1", "completed t1/r1", "start t1/r2", "completed t1/r2"]);
  });

  it("keeps its id on an end that comes after a new chat took its place", async () => {
    const { el, server, heard } = await onThread("t1", {});
    server.starts.push((init) => live(init, HEAD).response);
    void el.sendMessage("One");
    await settle();
    el.newChat();
    await settle();

    expect(heard).toEqual(["start t1/r1", "stopped t1/r1"]);
  });

  it("is told for a Continue after a run that met the round limit", async () => {
    const { el, server, heard } = await onThread("t1", { "data-max-tool-rounds": "1" });
    el.registerTool({
      name: "scroll_to",
      description: "Scroll.",
      parameters: { type: "object" },
      handler: () => "scrolled",
    });
    server.starts.push(
      () =>
        sse(
          [
            { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
            { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "scroll_to" },
            { type: "TOOL_CALL_ARGS", toolCallId: "c1", delta: "{}" },
            { type: "TOOL_CALL_END", toolCallId: "c1" },
            { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
          ]
            .map((event) => `data: ${JSON.stringify(event)}\n\n`)
            .join(""),
        ),
      () => sse(finishedRun("r2", "There")),
    );
    await el.sendMessage("Scroll");
    await settle();
    shadow(el).querySelector<HTMLButtonElement>('[part="run-notice-continue"]')?.click();
    await settle();

    expect(heard).toEqual(["start t1/r1", "round-limit t1/r1", "start t1/r2", "completed t1/r2"]);
  });
});

describe("a run the server never started", () => {
  it("has no start, and an end with no run id, when it is refused", async () => {
    quietAgentErrors();
    const { el, server, heard } = await onThread("t1", {});
    server.starts.push(() => json(403, { error: "no" }));
    await el.sendMessage("Go");
    await settle();

    expect(heard).toEqual(["failed t1/none"]);
  });

  it("has none either when it is stopped before the server answers", async () => {
    const { el, server, heard } = await onThread("t1", {});
    server.starts.push((init) => live(init, "").response);
    void el.sendMessage("Go");
    await settle();
    await el.stop();
    await settle();

    expect(heard).toEqual(["stopped t1/none"]);
  });

  it("tells nothing at all when the conversation could not be loaded", async () => {
    quietAgentErrors();
    const { el, server } = mount({});
    await settle();
    server.loadAnswers.push(() => json(500, {}));
    await el.switchThread("t1").catch(() => {});
    await settle();
    const heard = journal(el);
    queues(el, "Go");
    await settle();

    expect(server.starts_()).toEqual([]);
    expect(heard).toEqual([]);
  });
});

describe("a run the chat joins", () => {
  it("is told by the id of the run joined, not of the send that was refused for it", async () => {
    quietAgentErrors();
    const { el, server, heard } = await onThread("t1");
    server.running.add("t1");
    // The refused turn goes out by itself once the joined run is over.
    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => sse(finishedRun("r2", "Second")),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    void el.sendMessage("Go");
    await settle();
    await releaseWait();

    expect(heard).toEqual(["start t1/r1", "completed t1/r1", "start t1/r2", "completed t1/r2"]);
  });

  it("is told when a thread is opened on it", async () => {
    const { el, server } = mount();
    await settle();
    server.running.add("t1");
    server.replays.push(() => sse(recorded.replayFromStart));
    const heard = journal(el);
    await el.switchThread("t1");
    await settle();

    expect(heard).toEqual(["start t1/r1", "completed t1/r1"]);
  });

  it("is told when a check finds it", async () => {
    const { el, server } = mount();
    stand(server, resumed.before);
    await el.switchThread("t4");
    await settle();
    const heard = journal(el);
    stand(server, resumed.running);
    server.replays.push(() => sse(resumed.resumedReplay));
    await check();

    expect(heard).toEqual(["start t4/r8", "completed t4/r8"]);
  });

  it("is told again when it was left and the thread is opened once more", async () => {
    const { el, server, heard } = await onThread("t1");
    await startLiveRun(el, server);
    await el.switchThread("t2");
    await settle();
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.switchThread("t1");
    await settle();

    expect(heard).toEqual(["start t1/r1", "stopped t1/r1", "start t1/r1", "completed t1/r1"]);
  });
});

describe("a run that waits for an approval", () => {
  /** The chat's own turn, which asks for the approval. */
  async function asks(attrs?: Record<string, string>) {
    const { el, server } = mount(attrs);
    stand(server, resumed.before);
    await el.switchThread("t4");
    await settle();
    const heard = journal(el);
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    stand(server, resumed.parked);
    expect(approveButton(el)).not.toBeNull();
    expect(heard).toEqual(["start t4/r7"]);
    return { el, server, heard };
  }

  it("is told once, and ends once, when the approval is answered here", async () => {
    const { el, server, heard } = await asks();
    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(el)?.click();
    await settle();

    expect(heard).toEqual(["start t4/r7", "completed t4/r7"]);
  });

  it("is told as it goes on when an earlier page left it waiting", async () => {
    const { el, server } = mount();
    stand(server, resumed.parked);
    await el.switchThread("t4");
    await settle();
    const heard = journal(el);
    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(el)?.click();
    await settle();

    expect(heard).toEqual(["start t4/r8", "completed t4/r8"]);
  });

  it("ends under its own id when it is answered elsewhere and joined as it goes on", async () => {
    const { server, heard } = await asks();
    stand(server, resumed.running);
    server.replays.push(() => sse(resumed.resumedReplay));
    await check();

    expect(heard).toEqual(["start t4/r7", "completed t4/r7"]);
  });

  it("ends under its own id when it is answered elsewhere and found over", async () => {
    const { server, heard } = await asks();
    stand(server, resumed.after);
    await check();

    expect(heard).toEqual(["start t4/r7", "completed t4/r7"]);
  });

  it("ends under its own id when it is answered elsewhere and the join of what goes on fails", async () => {
    quietAgentErrors();
    const { server, heard } = await asks();
    stand(server, resumed.running);
    server.replays.push(() => json(500, {}));
    await check();

    expect(heard).toEqual(["start t4/r7", "failed t4/r7"]);
  });

  it("ends under its own id when it waits again, and that approval is answered here", async () => {
    const { el, server, heard } = await asks();
    stand(server, parkedAgain());
    await check();
    expect(heard).toEqual(["start t4/r7"]);
    server.starts.push(() => sse(finishedRun("r9", "All sent.", "t4")));
    emailButton(el)?.click();
    await settle();

    expect(heard).toEqual(["start t4/r7", "completed t4/r7"]);
  });

  it("ends under its own id when it is stopped before an answer", async () => {
    const { el, heard } = await asks();
    await el.stop();
    await settle();

    expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
  });

  it("is told as failed when it waits again and the answer to that is refused", async () => {
    quietAgentErrors();
    const { el, server, heard } = await asks();
    stand(server, parkedAgain());
    await check();
    server.starts.push(() => json(403, { error: "no" }));
    emailButton(el)?.click();
    await settle();

    expect(heard).toEqual(["start t4/r7", "failed t4/r7"]);
  });

  describe("and, answered elsewhere, waits again", () => {
    async function again() {
      const { el, server, heard } = await asks();
      stand(server, parkedAgain());
      await check();
      expect(emailButton(el)).not.toBeNull();
      return { el, server, heard };
    }

    it("ends once, under its own id, when that is stopped before an answer", async () => {
      const { el, heard } = await again();
      await el.stop();
      await settle();

      expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
    });

    it("ends once, under its own id, when the chat is removed with that on screen", async () => {
      const { el, heard } = await again();
      el.remove();
      await settle();

      expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
    });

    it.each<[string, (el: AgUiChat) => unknown]>([
      ["another thread is opened", (el) => el.switchThread("t2")],
      ["a new chat is started", (el) => el.newChat()],
      ["the chat is reloaded", (el) => el.reload()],
      [
        "the user changes",
        (el) => {
          el.setAttribute("user-key", "first");
          el.setAttribute("user-key", "second");
        },
      ],
      ["the host moves the chat", (el) => document.body.append(el)],
    ])("ends once, under its own id, when %s with that on screen", async (_, leaving) => {
      const { el, heard } = await again();
      await leaving(el);
      await settle();

      expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
    });
  });

  it("ends once, under its own id, when the join of what goes on is stopped unanswered", async () => {
    const { el, server, heard } = await asks();
    stand(server, resumed.running);
    server.replays.push((init) => live(init, "").response);
    await check();
    await el.stop();
    await settle();

    expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
  });

  it("ends once, under its own id, when a new chat takes its place with that join unanswered", async () => {
    const { el, server, heard } = await asks();
    stand(server, resumed.running);
    server.replays.push((init) => live(init, "").response);
    await check();
    el.newChat();
    await settle();

    expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
  });

  it("is told no second end when the chat is removed after it", async () => {
    const { el, heard } = await asks();
    await el.stop();
    await settle();
    el.remove();
    await settle();

    expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
  });

  describe("and goes on where the chat cannot follow it", () => {
    async function left(
      attrs?: Record<string, string>,
      ...probes: ((server: Server) => Response)[]
    ) {
      const { el, server, heard } = await asks({ "data-thread-status": "stream", ...attrs });
      listRow(server, resumed.parked.row, "e1");
      await settle();
      stand(server, resumed.running);
      server.probeAnswers.push(...probes.map((probe) => () => probe(server)));
      listRow(server, resumed.running.row, "e2");
      await settle();
      expect(approveButton(el)).toBeNull();
      expect(heard).toEqual(["start t4/r7"]);
      return { el, server, heard };
    }

    it("ends under its own id once a list says it is over", async () => {
      const { server, heard } = await left();
      stand(server, resumed.after);
      listRow(server, resumed.after.row, "e3");
      await settle();

      expect(heard).toEqual(["start t4/r7", "completed t4/r7"]);
    });

    it("ends as stopped when the person opens another thread first", async () => {
      const { el, heard } = await left();
      await el.switchThread("t2");
      await settle();

      expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
    });

    it("ends as stopped before the start of what the person sends next", async () => {
      const { el, server, heard } = await left();
      server.starts.push(() => sse(finishedRun("r9", "Here", "t4")));
      await el.sendMessage("And now?");
      await settle();

      expect(heard).toEqual(["start t4/r7", "stopped t4/r7", "start t4/r9", "completed t4/r9"]);
    });

    it.each([
      ["refused", 403],
      ["refused for the run that holds the thread, which is not joined", 409],
    ])("ends as stopped before the end of what is sent next and %s", async (_, status) => {
      quietAgentErrors();
      const { el, server, heard } = await left();
      server.starts.push(() => json(status, { error: "no" }));
      await el.sendMessage("And now?");
      await settle();

      expect(heard).toEqual(["start t4/r7", "stopped t4/r7", "failed t4/none"]);
    });

    /** The send is refused for `holder`, which the chat joins in its place. */
    async function joinsInstead(holder: string) {
      quietAgentErrors();
      // It may join, but the restore's own request for the run failed, so it did not.
      const { el, server, heard } = await left(
        { "data-detach-runs": "" },
        (at) => json(200, at.pages.get("t4")),
        () => json(500, {}),
      );
      const body = { ...resumed.answeredWhileRunning.body, run_id: holder };
      // The refused message waits for the joined run, and goes out again once that is over.
      server.starts.push(
        () => json(409, body),
        () => sse(finishedRun("r10", "Here", "t4")),
      );
      return { el, server, heard };
    }

    it("ends as stopped before the failed join of another run that refused what is sent next", async () => {
      const { el, server, heard } = await joinsInstead(resumed.answeredWhileRunning.body.run_id);
      server.replays.push(() => json(500, {}));
      await el.sendMessage("And now?");
      await settle();

      expect(heard).toEqual([
        "start t4/r7",
        "stopped t4/r7",
        "failed t4/none",
        "start t4/r10",
        "completed t4/r10",
      ]);
    });

    it("ends as stopped before the start of another run that refused what is sent next", async () => {
      const { el, server, heard } = await joinsInstead("r8");
      server.replays.push(() => sse(finishedRun("r8", "There", "t4")));
      await el.sendMessage("And now?");
      await settle();

      expect(heard).toEqual([
        "start t4/r7",
        "stopped t4/r7",
        "start t4/r8",
        "completed t4/r8",
        "start t4/r10",
        "completed t4/r10",
      ]);
    });

    it("ends under its own id when the join that fails is of the run it was told by", async () => {
      const { el, server, heard } = await joinsInstead("r7");
      server.replays.push(() => json(500, {}));
      await el.sendMessage("And now?");
      await settle();

      expect(heard).toEqual(["start t4/r7", "failed t4/r7", "start t4/r10", "completed t4/r10"]);
    });

    it("ends as stopped before the end of what is sent next and stopped unanswered", async () => {
      const { el, server, heard } = await left();
      server.starts.push((init) => live(init, "").response);
      void el.sendMessage("And now?");
      await settle();
      await el.stop();
      await settle();

      expect(heard).toEqual(["start t4/r7", "stopped t4/r7", "stopped t4/none"]);
    });

    it("ends as stopped, once, when the chat is removed", async () => {
      const { el, heard } = await left();
      el.remove();
      await settle();

      expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
    });

    it("ends as stopped, once, when the capabilities document remounts the chat", async () => {
      const { el, server, heard } = await left();
      vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
        url === "/agent/capabilities/"
          ? Promise.resolve(Response.json({ contractVersion: 1, surfaces: ["threads"] }))
          : server.handle(url, init),
      );
      const removed = vi.spyOn(el, "remove");
      el.setAttribute("data-capabilities-url", "/agent/capabilities/");
      await el.getCapabilities();
      await settle();

      expect(removed).toHaveBeenCalledTimes(1);
      expect(heard).toEqual(["start t4/r7", "stopped t4/r7"]);
    });
  });
});

describe("a switch held until the run is over", () => {
  it("waits for the queued message's run too", async () => {
    const { el, server, heard } = await onThread("t1", {});
    let queued: string | null = null;
    const release = (): void => {
      if (!el.running && queued !== null) {
        const id = queued;
        queued = null;
        void el.switchThread(id);
      }
    };
    el.addEventListener(RUN_FINISHED_EVENT, () => setTimeout(release));
    let first: ReturnType<typeof live> | undefined;
    let second: ReturnType<typeof live> | undefined;
    server.starts.push(
      (init) => {
        first = live(init, HEAD);
        return first.response;
      },
      (init) => {
        second = live(init, HEAD.replace("r1", "r2"));
        return second.response;
      },
    );
    const end = (runId: string): string =>
      `data: ${JSON.stringify({ type: "RUN_FINISHED", threadId: "t1", runId })}\n\n`;
    void el.sendMessage("One");
    await settle();
    queues(el, "Two");
    queued = "t2";
    first?.push(end("r1"));
    first?.end();
    await settle();
    expect(el.threadId).toBe("t1");
    expect(el.running).toBe(true);
    second?.push(end("r2"));
    second?.end();
    await settle();

    expect(el.threadId).toBe("t2");
    expect(heard).toEqual(["start t1/r1", "completed t1/r1", "start t1/r2", "completed t1/r2"]);
  });
});
