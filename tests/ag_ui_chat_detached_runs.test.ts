/** A run that outlives its connection (`data-detach-runs`): left, joined, stopped and refused. */

import { HttpAgent } from "@ag-ui/client";
import type { Message } from "@ag-ui/core";
import { describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, THREAD_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { DetachedHttpAgent } from "../src/core/detached_http_agent.js";
import { RunAnnouncer } from "../src/ui/progress/run_announcer.js";
import recorded from "./fixtures/detached_runs.json";
import queued from "./fixtures/queued_start.json";
import {
  composerSend,
  failedText,
  lastUserTurn,
  mount,
  quietAgentErrors,
  releaseWait,
  replays,
  settle,
  shadow,
  startInit,
  startLiveRun,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import {
  finishedRun,
  json,
  type Live,
  live,
  replayHalves,
  Server,
  sse,
} from "./helpers/detached_server.js";
import { settleChunks } from "./helpers/settle_chunks.js";

useDetachedChat();

describe("a detached run", () => {
  it("is finished on screen when its thread is switched away from and back, with no cancel", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    await startLiveRun(el, server);

    await el.switchThread("t2");
    await settle();
    expect(startInit(server)?.signal?.aborted).toBe(true);
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.switchThread("t1");
    await settle();

    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(server.to("cancel/")).toEqual([]);
    expect(el.running).toBe(false);
  });

  it("asks to detach on every request round", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    el.registerTool({
      name: "pick_colour",
      description: "Let the person pick a colour.",
      parameters: { type: "object", properties: {} },
      handler: () => "blue",
    });
    server.starts.push(
      () => sse(recorded.toolRound),
      () => sse(recorded.answerRound.body as string),
    );
    await el.sendMessage("Pick a colour for me");
    await settle();

    const props = server.starts_().map((body) => body["forwardedProps"]);
    expect(props).toEqual([{ detach: true }, { detach: true }]);
    expect(transcriptText(el)).toContain("You picked it.");
  });

  it("joins the run when its thread is opened, running until the run finishes", async () => {
    const { el, server } = mount();
    await el.switchThread("t2");
    server.running.add("t1");
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    await el.switchThread("t1");
    await settle();

    expect(el.running).toBe(true);
    expect(el.hasAttribute("data-running")).toBe(true);
    const [joined] = server.to("events/").filter((call) => !call.url.includes("limit"));
    expect(new Headers(joined?.init?.headers).get("accept")).toBe("text/event-stream");
    expect(joined?.url).toBe("/agent/threads/t1/events/?after=0");
    server.running.delete("t1");
    replay?.push(rest);
    replay?.end();
    await settle();

    expect(el.running).toBe(false);
    expect(el.hasAttribute("data-running")).toBe(false);
    expect(transcriptText(el)).toContain("partial answer and the rest");
  });

  it("joins the run on the thread it restores when it is inserted again", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    await settle();
    el.remove();
    server.running.add("t1");
    server.replays.push(() => sse(recorded.replayFromStart));
    document.body.appendChild(el);
    await settle();

    expect(transcriptText(el)).toContain("partial answer and the rest");
  });

  it("draws the replay's opening snapshot in place of the stored transcript, with no notice", async () => {
    const { el, server } = mount();
    server.stored.set("t1", [
      { id: "u0", role: "user", content: "stale question" },
      { id: "a0", role: "assistant", content: "stale answer" },
    ]);
    server.running.add("t1");
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.switchThread("t1");
    await settle();

    expect(transcriptText(el)).not.toContain("stale answer");
    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(shadow(el).querySelector(".run-notice--history-replaced")).toBeNull();
    expect(shadow(el).querySelector(".run-notice--interrupted")).toBeNull();
  });

  it("shows the dots again under the snapshot it draws, while the replay is still quiet", async () => {
    const { el, server } = mount();
    server.running.add("t1");
    const events = (recorded.replayFromStart as string).split("\n\n");
    const snapshot = events.findIndex((event) => event.includes("MESSAGES_SNAPSHOT"));
    expect(snapshot).toBeGreaterThan(0);
    server.replays.push(
      (init) => live(init, `${events.slice(0, snapshot + 1).join("\n\n")}\n\n`).response,
    );
    await el.switchThread("t1");
    await settle();

    expect(el.running).toBe(true);
    expect(shadow(el).querySelectorAll(".pending")).toHaveLength(1);
  });

  it("draws the earlier turns a later run's snapshot carries", async () => {
    const { el, server } = mount();
    server.stored.set("t4", [{ id: "a0", role: "assistant", content: "stale answer" }]);
    server.running.add("t4");
    server.replays.push(() => sse(recorded.secondTurnReplay));
    await el.switchThread("t4");
    await settle();

    expect(transcriptText(el)).toContain("First question");
    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(transcriptText(el)).not.toContain("stale answer");
  });

  it("still only notes a snapshot that arrives in an ordinary run", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    const snapshot = {
      type: "MESSAGES_SNAPSHOT",
      messages: [{ id: "x", role: "user", content: "x" }],
    };
    server.starts.push(() =>
      sse(
        [
          { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
          snapshot,
          { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
        ]
          .map((event) => `data: ${JSON.stringify(event)}\n\n`)
          .join(""),
      ),
    );
    await el.sendMessage("hello");
    await settle();

    expect(shadow(el).querySelector(".run-notice--history-replaced")).not.toBeNull();
    expect(transcriptText(el)).toContain("hello");
  });

  it("is restored from the store alone when the factory's agent cannot connect", async () => {
    const { el, server } = mount();
    el.agentFactory = (options) =>
      new HttpAgent({
        url: options.endpoint,
        threadId: "t1",
        fetch: (url, init) => fetch(url, init),
      });
    server.stored.set("t1", [{ id: "u0", role: "user", content: "stored question" }]);
    server.running.add("t1");
    const seen: boolean[] = [];
    new MutationObserver(() => seen.push(el.hasAttribute("data-running"))).observe(el, {
      attributes: true,
      attributeFilter: ["data-running"],
    });
    await el.switchThread("t1");
    await settle();

    expect(server.to("events/").map((call) => call.url)).toEqual([
      "/agent/threads/t1/events/?after=0&limit=1",
    ]);
    expect(seen).not.toContain(true);
    expect(transcriptText(el)).toContain("stored question");
  });

  it("does not join a run once a thread listener has moved the element on", async () => {
    const { el, server } = mount();
    server.running.add("t1");
    el.addEventListener(THREAD_EVENT, (event) => {
      if ((event as CustomEvent<{ reason: string }>).detail.reason === "switch") {
        el.newChat();
      }
    });
    await el.switchThread("t1");
    await settle();

    expect(server.to("events/").length).toBe(1);
    expect(el.running).toBe(false);
  });

  it("does not join a run whose thread was left while the server was asked", async () => {
    const { el, server } = mount();
    server.running.add("t1");
    let answer!: () => void;
    server.probeHold = new Promise((resolve) => {
      answer = resolve;
    });
    void el.switchThread("t1");
    await settle();
    el.newChat();
    answer();
    await settle();

    expect(server.to("events/").length).toBe(1);
    expect(el.running).toBe(false);
  });
});

describe("a joined run", () => {
  it("runs a frontend tool its replay ends on, and posts the next round rather than replaying again", async () => {
    const { el, server } = mount();
    el.registerTool({
      name: "pick_colour",
      description: "Let the person pick a colour.",
      parameters: { type: "object", properties: {} },
      handler: () => "blue",
    });
    await el.switchThread("t2");
    server.running.add("t3");
    server.replays.push(() => sse(recorded.toolRound));
    server.starts.push(() => sse(recorded.answerRound.body as string));
    await el.switchThread("t3");
    await settle();

    expect(replays(server).length).toBe(1);
    expect(server.starts_().length).toBe(1);
    expect(transcriptText(el)).toContain("You picked it.");
  });

  it("does not warn about a message id it streamed itself before the Stop", async () => {
    quietAgentErrors();
    const warn = vi.spyOn(console, "warn");
    const { el, server } = mount();
    await el.switchThread("t1");
    const stream = await startLiveRun(el, server);
    stream.push(`data: ${JSON.stringify({ type: "TEXT_MESSAGE_END", messageId: "id-1" })}\n\n`);
    await settle();
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    // Refused for longer than the chat waits for the run it stopped, which it then joins.
    server.starts.push(
      ...Array.from({ length: 19 }, () => () => json(409, recorded.busyStart.body)),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, "And another thing");
    await vi.advanceTimersByTimeAsync(32_000);
    await settle();

    expect(replays(server)).toHaveLength(1);
    expect(transcriptText(el)).toContain("a fresh answer");
    expect(warn.mock.calls.flat().join(" ")).not.toContain("reused message id");
  });

  it("is not joined twice when its replay is itself refused", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t2");
    server.running.add("t1");
    server.replays.push(() => json(409, { ...recorded.busyStart.body, run_id: "r2" }));
    await el.switchThread("t1");
    await settle();

    expect(replays(server).length).toBe(1);
    expect(failedText(el)).toContain("HTTP 409");
  });

  it("shows no unfinished-run notice for a stored question while its answer is still coming", async () => {
    const { el, server } = mount();
    server.stored.set("t1", [{ id: "u0", role: "user", content: "stored question" }]);
    server.running.add("t1");
    const [head] = replayHalves();
    const opening = head.slice(0, head.indexOf("\n\n") + 2);
    server.replays.push((init) => live(init, opening).response);
    await el.switchThread("t1");
    await settle();

    expect(el.running).toBe(true);
    expect(transcriptText(el)).toContain("stored question");
    expect(shadow(el).querySelector(".run-notice--interrupted")).toBeNull();
  });

  it("is not asked about when the restore resumes a navigating call", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    server.running.add("t1");
    el.conversationStore.saveCheckpoint("t1", { toolCallId: "nav-1" });
    server.starts.push(() => sse(finishedRun("r9", "resumed")));
    await el.switchThread("t1");
    await settle();

    expect(server.to("events/")).toEqual([]);
  });

  it("reports no thread change for a thread left while the server was asked", async () => {
    const { el, server } = mount();
    server.running.add("t1");
    let answer!: () => void;
    server.probeHold = new Promise((resolve) => {
      answer = resolve;
    });
    const reported: string[] = [];
    el.addEventListener(THREAD_EVENT, (event) => {
      reported.push((event as CustomEvent<{ threadId: string }>).detail.threadId);
    });
    void el.switchThread("t1");
    await settle();
    el.newChat();
    const left = reported.length;
    answer();
    await settle();

    expect(reported.slice(left)).not.toContain("t1");
  });

  it("sends a turn the composer parked during the restore once it has ended", async () => {
    const { el, server } = mount();
    const { answer, finish } = await openWhileRunning(server, el);
    composerSend(el, "typed turn");
    answer();
    await settle();
    expect(server.starts_()).toEqual([]);
    server.starts.push(() => sse(finishedRun("r9", "the typed answer")));
    await finish();

    expect(server.starts_().map(lastUserTurn)).toEqual(["typed turn"]);
  });
});

describe("Stop on a detached run", () => {
  it("posts the thread's cancel with the element's headers and credentials, then aborts", async () => {
    const { el, server } = mount({ "data-detach-runs": "", credentials: "include" });
    el.getHeaders = () => ({ "X-CSRFToken": "fresh" });
    await el.switchThread("t1");
    await startLiveRun(el, server);
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();

    const [cancel] = server.to("cancel/");
    expect(cancel?.url).toBe("/agent/threads/t1/cancel/");
    expect(cancel?.method).toBe("POST");
    expect(cancel?.init?.headers).toMatchObject({ "X-CSRFToken": "fresh" });
    expect(cancel?.init?.credentials).toBe("include");
    expect(startInit(server)?.signal?.aborted).toBe(true);
    expect(shadow(el).querySelector(".stopped-note")).not.toBeNull();
  });

  it("says nothing when the run had already ended (a 404)", async () => {
    const { el, server } = mount();
    server.cancelStatus = 404;
    const errors = vi.spyOn(console, "error");
    await el.switchThread("t1");
    await startLiveRun(el, server);
    const input = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle();

    expect(server.to("cancel/").length).toBe(1);
    expect(errors).not.toHaveBeenCalled();
    expect(shadow(el).querySelector(".message--failed")).toBeNull();
  });

  it("is posted for the thread on screen when it is deleted mid-run, and not when idle", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    el.deleteThread("t1");
    await settle();
    expect(server.to("cancel/")).toEqual([]);

    await el.switchThread("t1");
    await startLiveRun(el, server);
    el.deleteThread("t1");
    await settle();
    expect(server.to("cancel/").map((call) => call.url)).toEqual(["/agent/threads/t1/cancel/"]);
  });
});

describe("a start refused because a run holds the thread", () => {
  it("joins the run, keeps the turn queued, and sends it once that run has ended", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    // Another tab's run.
    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    const input = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
    if (input === null) {
      throw new Error("no composer");
    }
    input.value = "And another thing";
    const said = vi.spyOn(RunAnnouncer.prototype, "announce");
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();

    expect(el.running).toBe(true);
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toContain("And another thing");
    // Sent at once, so nothing was said of it until the server's refusal parked it.
    expect(said.mock.calls.filter(([text]) => text === "Waiting to send")).toHaveLength(1);
    said.mockRestore();
    expect(server.starts_().length).toBe(1);
    replay?.push(rest);
    replay?.end();
    await settle();

    const bodies = server.starts_();
    expect(bodies.length).toBe(2);
    const messages = bodies[1]?.["messages"] as { role: string; content: unknown }[];
    expect(messages.at(-1)).toMatchObject({ role: "user", content: "And another thing" });
    expect(messages.filter((message) => message.content === "And another thing").length).toBe(1);
    expect(transcriptText(el)).toContain("a fresh answer");
    expect(el.running).toBe(false);
  });

  it("fails on a second refusal naming the same run rather than replaying it again", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => json(409, recorded.busyStart.body),
      () => json(409, recorded.busyStart.body),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.sendMessage("first");
    await settle();
    await releaseWait();

    expect(server.starts_().length).toBe(3);
    expect(server.to("events/").filter((call) => !call.url.includes("limit")).length).toBe(1);
    expect(shadow(el).querySelector(".message--failed")?.textContent).toContain(
      "the thread has a run in progress",
    );
  });

  it("sends the parked turn once when the server lets go of the joined run a moment late", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => json(409, recorded.busyStart.body),
      () => sse(finishedRun("r9", "the parked answer")),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.sendMessage("first");
    await settle();
    await releaseWait();

    expect(failedText(el)).toBe("");
    expect(transcriptText(el)).toContain("the parked answer");
    expect(server.starts_().map(lastUserTurn)).toEqual(["first", "first", "first"]);
    const messages = server.starts_()[2]?.["messages"] as { content: unknown }[];
    expect(messages.filter((message) => message.content === "first").length).toBe(1);
    expect(replays(server).length).toBe(1);
    expect(errors).not.toHaveBeenCalledWith(expect.stringContaining("run in progress"));
  });

  it("leaves a chat moved in the page while it waits for its own last run able to send", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(
      () => sse(finishedRun("r1", "one")),
      () => json(409, { ...(recorded.busyStart.body as object), run_id: "r1" }),
      () => sse(finishedRun("r3", "three")),
    );
    await el.sendMessage("first");
    await settle();
    void el.sendMessage("second");
    await vi.advanceTimersByTimeAsync(100);
    expect(server.starts_()).toHaveLength(2);
    el.remove();
    await vi.advanceTimersByTimeAsync(20);
    document.body.append(el);
    await releaseWait();

    expect(el.running).toBe(false);
    void el.sendMessage("third");
    await settle();
    expect(server.starts_().map(lastUserTurn)).toEqual(["first", "second", "third"]);
  });

  it("joins the run for a host action, with no turn to send again", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.run({ forwardedProps: { action: "approve" } });
    await settle();

    expect(server.starts_()[0]?.["forwardedProps"]).toEqual({ action: "approve", detach: true });
    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it("keeps a refused turn's attachments, and sends them with it once that run has ended", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    const file = { id: "f1", name: "a.png", mime: "image/png", size: 1 };
    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    void el.sendMessage("Describe this", [file]);
    await settle();
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toBe("Describe this");
    replay?.push(rest);
    replay?.end();
    await settle();

    const messages = server.starts_()[1]?.["messages"] as { metadata?: unknown }[];
    expect(messages.at(-1)).toMatchObject({
      content: "Describe this",
      metadata: { attachments: [file] },
    });
  });

  it("keeps a refused turn's mentions, and sends and marks them once that run has ended", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    const ana = { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" };
    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    void el.sendMessage("Ask @Ana Silva", { mentions: [ana] });
    await settle();
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toBe("Ask @Ana Silva");
    replay?.push(rest);
    replay?.end();
    await settle();

    const messages = server.starts_()[1]?.["messages"] as { metadata?: unknown }[];
    expect(messages.at(-1)?.metadata).toEqual({ mentions: [ana] });
    expect(shadow(el).querySelector(".mention")?.textContent).toBe("@Ana Silva");
  });

  it("queues a refused turn that had only attachments under its files' names", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    void el.sendMessage("", [
      { id: "f1", name: "a.png", mime: "image/png", size: 1 },
      { id: "f2", name: "b.pdf", mime: "application/pdf", size: 1 },
    ]);
    await settle();
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toBe("a.png, b.pdf");
    replay?.push(rest);
    replay?.end();
    await settle();

    expect(transcriptText(el)).toContain("a fresh answer");
    const messages = server.starts_()[1]?.["messages"] as { metadata?: unknown }[];
    expect(messages.at(-1)).toMatchObject({
      content: "",
      metadata: { attachments: [{ id: "f1" }, { id: "f2" }] },
    });
  });

  it.each<[string, (el: AgUiChat) => void]>([
    ["a Stop", (el) => void el.stop()],
    ["a press on it", (el) => shadow(el).querySelector<HTMLElement>(".queued-chip")?.click()],
  ])("puts the files of a refused turn back in the tray when %s ends its wait", async (_, end) => {
    quietAgentErrors();
    const { el, server } = mount({ "data-detach-runs": "", "data-attachments-url": "/uploads/" });
    await settleChunks();
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head] = replayHalves();
    server.replays.push((init) => live(init, head).response);
    void el.sendMessage("", [{ id: "f1", name: "a.png", mime: "image/png", size: 1 }]);
    await settle();
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toBe("a.png");
    end(el);
    await settle();

    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
    expect(
      shadow(el).querySelector(".attachment-tray .attachment-chip--ready")?.textContent,
    ).toContain("a.png");
  });

  const parkedFile = { id: "f1", name: "a.png", mime: "image/png", size: 1 };

  /** A chat on thread t1 whose next send is refused because a run holds the thread. */
  async function parking(attributes: Record<string, string> = {}) {
    quietAgentErrors();
    const { el, server } = mount({ "data-detach-runs": "", ...attributes });
    await settleChunks();
    await el.switchThread("t1");
    const refuse = (run = recorded.busyStart.body.run_id): void => {
      server.starts.push(() => json(409, { ...recorded.busyStart.body, run_id: run }));
      const [head] = replayHalves();
      server.replays.push((init) => live(init, head).response);
    };
    refuse();
    return { el, server, refuse };
  }

  const leaving: [string, (el: AgUiChat) => unknown][] = [
    ["a Stop", (el) => el.stop()],
    ["New chat", (el) => el.newChat()],
    ["a thread switch", (el) => el.switchThread("t2")],
  ];

  const trayNames = (el: AgUiChat): (string | null | undefined)[] =>
    [...shadow(el).querySelectorAll(".attachment-tray .attachment-chip")].map(
      (chip) => chip.querySelector(".attachment-chip-name")?.textContent,
    );

  /** Send `text` once the joined run is over, and return the files the server was sent with it. */
  async function filesSentAfter(el: AgUiChat, server: Server, text: string): Promise<unknown> {
    server.running.clear();
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, text);
    await settle();
    const messages = server.starts_().at(-1)?.["messages"] as {
      content?: unknown;
      metadata?: { attachments?: { id: string }[] };
    }[];
    expect(messages.at(-1)?.content).toBe(text);
    return messages.at(-1)?.metadata?.attachments?.map(({ id }) => id);
  }

  it.each<[string, (el: AgUiChat) => unknown]>([
    ...leaving,
    ["a press on it", (el) => shadow(el).querySelector<HTMLElement>(".queued-chip")?.click()],
  ])("drops a refused turn's files where nothing can show them, after %s", async (_, end) => {
    const { el, server } = await parking();
    void el.sendMessage("", [parkedFile]);
    await settle();
    void end(el);
    await settle();
    // The press leaves the joined run going.
    void el.stop();
    await settle();

    expect(await filesSentAfter(el, server, "unrelated")).toBeUndefined();
  });

  it.each(leaving)(
    "holds a file the refused turn's host had in the tray once, after %s",
    async (_, end) => {
      const { el, server } = await parking({ "data-attachments-url": "/uploads/" });
      el.uploadHandler = () => Promise.resolve(parkedFile);
      el.remove();
      document.body.append(el);
      await settleChunks();
      await el.switchThread("t1");
      el.attachFile(new File(["x"], "a.png", { type: "image/png" }));
      await settle();
      void el.sendMessage("look", [parkedFile]);
      await settle();
      void end(el);
      await settle();

      expect(trayNames(el)).toEqual(["a.png"]);
      expect(await filesSentAfter(el, server, "again")).toEqual(["f1"]);
    },
  );

  it("holds a file once while no tray shows it, and lets go of it once a message has it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.doMock("../src/ui/composer/upload_tray.js", () => {
      throw new Error("offline");
    });
    const { el, server, refuse } = await parking({ "data-attachments-url": "/uploads/" });
    for (const attempt of ["first", "second"]) {
      // A run the chat has not stopped, so the send is parked rather than waiting for it.
      if (attempt === "second") {
        refuse("r2");
      }
      void el.sendMessage("", [parkedFile]);
      await settle();
      expect(shadow(el).querySelector(".queued-chip")?.textContent).toBe("a.png");
      void el.stop();
      await settle();
    }
    vi.doUnmock("../src/ui/composer/upload_tray.js");

    expect(await filesSentAfter(el, server, "again")).toEqual(["f1"]);
    expect(await filesSentAfter(el, server, "more")).toBeUndefined();
  });

  it.each(leaving)("returns a refused turn's files without a word on %s", async (_, end) => {
    const { el } = await parking({ "data-attachments-url": "/uploads/" });
    void el.sendMessage("", [parkedFile]);
    await settle();
    const said = vi.spyOn(RunAnnouncer.prototype, "announce");
    void end(el);
    await settle();

    expect(trayNames(el)).toEqual(["a.png"]);
    expect(said.mock.calls.flat().filter((words) => words.startsWith("Files stay"))).toEqual([]);
    expect(shadow(el).querySelector("[role=status]")?.textContent).not.toContain("Files stay");
  });

  it("is an error for an agent that cannot connect", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    el.agentFactory = (options) =>
      new HttpAgent({
        url: options.endpoint,
        threadId: "t1",
        fetch: (url, init) => fetch(url, init),
      });
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain("the thread has a run in progress");
    expect(replays(server)).toEqual([]);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it("is an error when the refusal names another thread", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => json(409, { ...recorded.busyStart.body, thread_id: "t9" }));
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain("the thread has a run in progress");
    expect(replays(server)).toEqual([]);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it.each([
    ["a 500 that names the thread and a run", () => json(500, recorded.busyStart.body), "HTTP 500"],
    ["a 409 that names no run", () => json(409, { thread_id: "t1" }), "HTTP 409"],
    ["a 409 whose body is text", () => new Response("busy", { status: 409 }), "HTTP 409: busy"],
    ["a 409 whose body is null", () => json(409, null), "HTTP 409: null"],
  ])("is an error, not a reattach, for %s", async (_name, answer, shown) => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(answer);
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain(shown);
    expect(replays(server)).toEqual([]);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it("is the failure itself when the request fails with something that is not an Error", async () => {
    quietAgentErrors();
    const { el } = mount();
    el.agentFactory = (options) =>
      new DetachedHttpAgent({
        url: options.endpoint,
        fetch: () => Promise.reject("offline"),
        eventsUrl: "/agent/threads/t1/events/",
      });
    await el.switchThread("t1");
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain("offline");
  });

  it("is an error when a later request after the joined run fails, not a second reattach", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => json(500, { error: "boom" }),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    void el.sendMessage("first");
    await settle();

    expect(server.starts_().length).toBe(2);
    expect(replays(server).length).toBe(1);
    expect(failedText(el)).toContain("HTTP 500");
  });
});

describe("a host that acts while the run a refused question joins is drawn", () => {
  const drawing = { id: "a-1", role: "activity", activityType: "host-card", content: {} };
  const before = [
    { id: "u-0", role: "user", content: "the old thread" },
    drawing,
    { id: "m-0", role: "assistant", content: "an old answer" },
  ];
  /** The joined run as far as its snapshot. */
  const opening = [
    { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
    { type: "MESSAGES_SNAPSHOT", messages: before },
  ]
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");

  /** "first" sent on `t1`, refused for `r1`, whose snapshot draws a card that runs `act`. */
  async function refusedWhile(act: (el: AgUiChat) => void, store?: ClientConversationStore) {
    quietAgentErrors();
    const { el, server } = mount(undefined, store);
    await el.switchThread("t1");
    el.registerActivityRenderer({
      type: "host-card",
      render: () => {
        act(el);
        const card = document.createElement("p");
        card.textContent = "a host card";
        return card;
      },
    });
    server.starts.push(() => json(409, recorded.busyStart.body));
    server.replays.push((init) => live(init, opening).response);
    const sent = el.sendMessage("first");
    await settle();
    await sent;
    await settle();
    return { el, server };
  }

  it("draws nothing of the thread left in the new chat it starts", async () => {
    let started = false;
    const { el } = await refusedWhile((chat) => {
      if (!started) {
        started = true;
        chat.newChat();
      }
    });

    expect(started).toBe(true);
    expect(transcriptText(el)).not.toContain("the old thread");
    expect(transcriptText(el)).not.toContain("an old answer");
    expect(transcriptText(el)).not.toContain("a host card");
    expect(shadow(el).querySelector(".pending")).toBeNull();
    expect(el.running).toBe(false);
  });

  it("keeps the question at the end of the thread when it stops the run", async () => {
    const { el, server } = await refusedWhile((chat) => void chat.stop());

    expect(server.starts_()).toHaveLength(1);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
    expect(transcriptText(el)).toContain("first");
    expect(shadow(el).querySelector(".pending")).toBeNull();
  });

  it("keeps the question in the thread when it takes the chat out of the page", async () => {
    let saved: readonly Message[] = [];
    const { el } = await refusedWhile((chat) => chat.remove(), {
      threadId: () => "t1",
      loadMessages: () => Promise.resolve([]),
      saveMessages: (_threadId, messages) => {
        saved = [...messages];
      },
      loadCheckpoint: () => null,
      saveCheckpoint: () => {},
      clear: () => {},
      listThreads: () => Promise.resolve([]),
      setActiveThread: () => {},
      renameThread: () => {},
    });

    expect(el.isConnected).toBe(false);
    expect(saved.at(-1)).toMatchObject({ role: "user", content: "first" });
  });

  it("puts no question on the waiting row when the store's save of the refusal stops the run", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    const save = el.conversationStore.saveMessages.bind(el.conversationStore);
    let saves = 0;
    el.conversationStore.saveMessages = (...saved) => {
      save(...saved);
      saves += 1;
      if (saves === 2) {
        void el.stop();
      }
    };
    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => sse(finishedRun("r9", "answered")),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    void el.sendMessage("first");
    await settle();

    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
    expect(server.starts_()).toHaveLength(1);
    expect(el.running).toBe(false);
  });
});

/** Open `t1` while its run goes on, holding the server's answer to the probe until `answer()`. */
async function openWhileRunning(
  server: Server,
  el: AgUiChat,
): Promise<{
  answer: () => void;
  finish: () => Promise<void>;
}> {
  await el.switchThread("t2");
  server.running.add("t1");
  let answer!: () => void;
  server.probeHold = new Promise((resolve) => {
    answer = resolve;
  });
  const [head, rest] = replayHalves();
  let replay: Live | undefined;
  server.replays.push((init) => {
    replay = live(init, head);
    return replay.response;
  });
  void el.switchThread("t1");
  await settle();
  return {
    answer,
    finish: async () => {
      server.running.delete("t1");
      replay?.push(rest);
      replay?.end();
      await settle();
    },
  };
}

describe("a host send made while the restore joins a run", () => {
  it("waits for the joined run and is sent after it, ahead of a turn the composer parked", async () => {
    const { el, server } = mount();
    const { answer, finish } = await openWhileRunning(server, el);
    let sent: boolean | undefined;
    void el.sendMessage("host turn").then((result) => {
      sent = result;
    });
    const input = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
    if (input === null) {
      throw new Error("no composer");
    }
    input.value = "typed turn";
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    answer();
    await settle();

    expect(el.running).toBe(true);
    expect(sent).toBeUndefined();
    expect(server.starts_()).toEqual([]);
    server.starts.push(
      () => sse(finishedRun("r8", "the host's answer")),
      () => sse(finishedRun("r9", "the typed answer")),
    );
    await finish();

    expect(sent).toBe(true);
    expect(server.starts_().map(lastUserTurn)).toEqual(["host turn", "typed turn"]);
    expect(transcriptText(el)).toContain("the typed answer");
  });

  it("is not sent when the joined run is stopped", async () => {
    const { el, server } = mount();
    const { answer } = await openWhileRunning(server, el);
    const sent = el.sendMessage("host turn");
    answer();
    await settle();
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();

    expect(await sent).toBe(false);
    await settle();
    expect(server.starts_()).toEqual([]);
  });

  it("is not sent when New chat is pressed during the joined run", async () => {
    const { el, server } = mount();
    const { answer } = await openWhileRunning(server, el);
    const sent = el.sendMessage("host turn");
    answer();
    await settle();
    el.newChat();

    expect(await sent).toBe(false);
    await settle();
    expect(server.starts_()).toEqual([]);
  });
});

describe("a start a queued mount answers with its ids", () => {
  it("follows the run log, renders the run, and keeps the turn for the next request", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => json(queued.queuedStart.status, queued.queuedStart.body));
    server.replays.push(() => sse(queued.queuedReplay));
    await el.sendMessage("Queue this one");
    await settle();

    expect(failedText(el)).toBe("");
    expect(transcriptText(el)).toContain("Queue this one");
    expect(transcriptText(el)).toContain("queued answer");
    expect(replays(server).map((call) => call.url)).toEqual(["/agent/threads/t1/events/?after=0"]);
    expect(el.running).toBe(false);
    server.starts.push(() => sse(finishedRun("r9", "the next answer")));
    await el.sendMessage("And then");
    await settle();

    const messages = server.starts_()[1]?.["messages"] as { role: string; content: unknown }[];
    expect(messages.map((message) => [message.role, message.content])).toEqual([
      ["user", "Queue this one"],
      ["assistant", "queued answer"],
      ["user", "And then"],
    ]);
  });
});

describe("a data-threads-url set after the element connected", () => {
  it("is not warned about before the element connects", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("data-threads-url", "/late/threads/");

    expect(warn).not.toHaveBeenCalled();
  });

  it("is where the next reattach and cancel go", async () => {
    quietAgentErrors();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => sse(finishedRun("r8", "a first answer")));
    await el.sendMessage("hello");
    await settle();
    el.setAttribute("data-threads-url", "/late/threads/");
    el.setAttribute("data-threads-url", "/late/threads/");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(
      "The next run replay and cancel go to the new URL, but the thread list",
    );

    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => sse(finishedRun("r9", "a later answer")),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.sendMessage("again");
    await settle();
    expect(replays(server).map((call) => call.url)).toEqual(["/late/threads/t1/events/?after=0"]);

    await startLiveRun(el, server);
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    expect(server.to("cancel/").map((call) => call.url)).toEqual(["/late/threads/t1/cancel/"]);
  });
});

describe("without data-detach-runs", () => {
  it("asks nothing, sends no detach, and a switch or a Stop cancels by aborting as before", async () => {
    const { el, server } = mount({});
    await el.switchThread("t1");
    await startLiveRun(el, server);
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    await startLiveRun(el, server);
    await el.switchThread("t2");
    await el.switchThread("t1");
    await settle();

    expect(server.to("events/")).toEqual([]);
    expect(server.to("cancel/")).toEqual([]);
    expect(server.starts_().map((body) => body["forwardedProps"])).toEqual([{}, {}]);
    expect(startInit(server, 0)?.signal?.aborted).toBe(true);
    expect(startInit(server, 1)?.signal?.aborted).toBe(true);
  });

  it("does nothing without data-threads-url either", async () => {
    const server = new Server();
    vi.stubGlobal("fetch", vi.fn(server.handle));
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-detach-runs", "");
    document.body.appendChild(el);
    server.starts.push(() => sse(finishedRun("r1", "ok")));
    await el.sendMessage("hello");
    await settle();

    expect(server.starts_()[0]?.["forwardedProps"]).toEqual({});
    expect(server.to("events/")).toEqual([]);
  });

  it("joins the run on a 409 when detachRuns is set after the first turn", async () => {
    const { el, server } = mount({});
    await el.switchThread("t1");
    server.starts.push(() => sse(finishedRun("r0", "first answer")));
    await el.sendMessage("first");
    await settle();
    el.detachRuns = true;
    server.starts.push(() => json(409, recorded.busyStart.body));
    server.replays.push(() => sse(recorded.replayFromStart));
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, "And another thing");
    await settle();

    expect(replays(server).length).toBe(1);
    expect(failedText(el)).toBe("");
    expect(transcriptText(el)).toContain("a fresh answer");
  });

  it("shows a 409 as an error, and joins nothing", async () => {
    quietAgentErrors();
    const { el, server } = mount({});
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain("the thread has a run in progress");
    expect(server.to("events/")).toEqual([]);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it("reflects the detachRuns property as the attribute", () => {
    const { el } = mount({});
    expect(el.detachRuns).toBe(false);
    el.detachRuns = true;
    expect(el.hasAttribute("data-detach-runs")).toBe(true);
    el.detachRuns = false;
    expect(el.hasAttribute("data-detach-runs")).toBe(false);
  });
});
