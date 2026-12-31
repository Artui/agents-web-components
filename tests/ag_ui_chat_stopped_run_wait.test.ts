/** A message sent while the server is still ending the run that Stop has just stopped (`data-detach-runs`). */

import { describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { MemoryStore } from "../src/core/memory_store.js";
import recorded from "./fixtures/detached_runs.json";
import {
  composerSend,
  failedText,
  lastUserTurn,
  mount,
  quietAgentErrors,
  replays,
  settle,
  shadow,
  startLiveRun,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import { finishedRun, json, live, type Server, sse } from "./helpers/detached_server.js";
import { settleChunks } from "./helpers/settle_chunks.js";

useDetachedChat();

/** The refusal of a start while `runId` holds `t1`, which the recorded run is `r1` of. */
function heldBy(runId = "r1"): () => Response {
  return () => json(409, { ...recorded.busyStart.body, run_id: runId });
}

/** A chat on `t1` whose run was stopped after some of its answer, over a store the test can read. */
async function stoppedChat(stop: (el: AgUiChat) => void = pressStop) {
  quietAgentErrors();
  const store = new MemoryStore();
  const { el, server } = mount({ "data-detach-runs": "" }, store);
  await el.switchThread("t1");
  await startLiveRun(el, server);
  stop(el);
  await settle();
  // What the thread's probe answers, which only a restore asks.
  server.running.delete("t1");
  return { el, server, store };
}

function pressStop(el: AgUiChat): void {
  shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
}

function pressKey(el: AgUiChat, key: string): void {
  shadow(el)
    .querySelector("textarea")
    ?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function composed(el: AgUiChat): string | undefined {
  return shadow(el).querySelector("textarea")?.value;
}

function button(el: AgUiChat): string | null | undefined {
  return shadow(el).querySelector(".send")?.getAttribute("aria-label");
}

function stoppedNotes(el: AgUiChat): number {
  return shadow(el).querySelectorAll(".stopped-note").length;
}

function chips(el: AgUiChat): (string | null)[] {
  return [...shadow(el).querySelectorAll(".queued-chip")].map((chip) => chip.textContent);
}

function drawn(el: AgUiChat, text: string): number {
  return transcriptText(el).split(text).length - 1;
}

/** The user turns of the last run request. */
function sent(server: Server): unknown[] {
  const messages = server.starts_().at(-1)?.["messages"] as { role: string; content: unknown }[];
  return messages.filter(({ role }) => role === "user").map(({ content }) => content);
}

async function stored(store: MemoryStore): Promise<unknown[]> {
  const messages = (await store.loadMessages("t1")) ?? [];
  return messages.filter(({ role }) => role === "user").map(({ content }) => content);
}

/** Type `text` and press Enter, which queues it while a run goes on. */
function type(el: AgUiChat, text: string): void {
  const input = shadow(el).querySelector("textarea") as HTMLTextAreaElement;
  input.value = text;
  pressKey(el, "Enter");
}

/** Stop, then a message, which the server refuses until a test gives it something else to answer. */
async function waitingChat() {
  return waiting(await stoppedChat());
}

/** The same over the element's own store, which reads the thread from the server. */
async function waitingServerChat(attributes?: Record<string, string>) {
  quietAgentErrors();
  const { el, server } = mount(attributes);
  await el.switchThread("t1");
  await startLiveRun(el, server);
  pressStop(el);
  await settle();
  server.running.delete("t1");
  server.stored.set("t1", [{ id: "u-r1", role: "user", content: "Tell me the rest" }]);
  return waiting({ el, server });
}

async function waiting<Chat extends { el: AgUiChat; server: Server }>(chat: Chat): Promise<Chat> {
  chat.server.starts.push(heldBy());
  composerSend(chat.el, "And another thing");
  await vi.advanceTimersByTimeAsync(100);
  expect(chat.server.starts_()).toHaveLength(2);
  expect(chat.el.running).toBe(true);
  return chat;
}

const PLAN = { id: "f1", name: "plan.pdf", mime: "application/pdf", size: 3 };
const BOTH = ["Tell me the rest", "And another thing"];

describe("a message refused because the run just stopped still holds the thread", () => {
  it.each<[string, (el: AgUiChat) => void]>([
    ["the button", pressStop],
    ["Escape", (el) => pressKey(el, "Escape")],
    ["stop()", (el) => void el.stop()],
  ])("waits for that run after a Stop by %s, and is then answered", async (_, stop) => {
    const { el, server, store } = await stoppedChat(stop);
    server.starts.push(heldBy(), heldBy());
    composerSend(el, "And another thing");
    await vi.advanceTimersByTimeAsync(400);

    expect(server.starts_()).toHaveLength(3);
    expect(replays(server)).toEqual([]);
    expect(el.running).toBe(true);
    expect(button(el)).toBe("Stop");
    expect(chips(el)).toEqual([]);
    expect(stoppedNotes(el)).toBe(1);
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    await vi.advanceTimersByTimeAsync(500);
    await settle();

    expect(replays(server)).toEqual([]);
    expect(server.starts_()).toHaveLength(4);
    expect(transcriptText(el)).toContain("a fresh answer");
    expect(stoppedNotes(el)).toBe(1);
    expect(drawn(el, "Tell me the rest")).toBe(1);
    expect(shadow(el).querySelectorAll(".message--assistant")).toHaveLength(2);
    expect(drawn(el, "And another thing")).toBe(1);
    expect(sent(server)).toEqual(BOTH);
    expect(await stored(store)).toEqual(BOTH);
    expect(el.running).toBe(false);
    expect(failedText(el)).toBe("");
  });

  it("still waits for that run after one started in another thread", async () => {
    const { el, server } = await stoppedChat();
    await el.switchThread("t2");
    server.starts.push(() => sse(finishedRun("r5", "elsewhere", "t2")));
    await el.sendMessage("Over here");
    await settle();
    await el.switchThread("t1");
    await settle();
    server.starts.push(heldBy(), () => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, "And another thing");
    await vi.advanceTimersByTimeAsync(600);
    await settle();

    expect(replays(server)).toEqual([]);
    expect(server.starts_()).toHaveLength(4);
    expect(transcriptText(el)).toContain("a fresh answer");
    expect(failedText(el)).toBe("");
  });

  it("waits for a run it was joining, stopped before the replay said which it is", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    server.running.add("t1");
    server.stored.set("t1", [{ id: "u-r1", role: "user", content: "Tell me the rest" }]);
    server.replays.push((init) => live(init, "").response);
    await el.switchThread("t1");
    await settle();
    expect(el.running).toBe(true);
    pressStop(el);
    await settle();
    server.running.delete("t1");
    server.starts.push(heldBy(), () => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, "And another thing");
    await vi.advanceTimersByTimeAsync(600);
    await settle();

    expect(server.to("cancel/")).toHaveLength(1);
    expect(replays(server)).toHaveLength(1);
    expect(server.starts_()).toHaveLength(2);
    expect(transcriptText(el)).toContain("a fresh answer");
    expect(chips(el)).toEqual([]);
  });

  it("waits for a run stopped before its stream named it, by the id its request sent", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push((init) => live(init, "").response);
    void el.sendMessage("Tell me the rest");
    await settle();
    pressStop(el);
    await settle();
    server.starts.push(heldBy(String(server.starts_()[0]?.["runId"])), () =>
      sse(finishedRun("r9", "a fresh answer")),
    );
    composerSend(el, "And another thing");
    await vi.advanceTimersByTimeAsync(300);
    await settle();

    expect(replays(server)).toEqual([]);
    expect(sent(server)).toEqual(BOTH);
    expect(transcriptText(el)).toContain("a fresh answer");
  });

  it("carries its files and mentions into the request that is taken", async () => {
    const { el, server } = await stoppedChat();
    server.starts.push(heldBy(), () => sse(finishedRun("r9", "a fresh answer")));
    const attachments = [{ id: "f1", name: "plan.pdf", mime: "application/pdf", size: 3 }];
    const mentions = [{ kind: "user", id: "7", text: "@Ada", label: "Ada" }];
    void el.sendMessage("Ask @Ada", { attachments, mentions });
    await vi.advanceTimersByTimeAsync(300);
    await settle();

    expect(replays(server)).toEqual([]);
    const messages = server.starts_()[2]?.["messages"] as { metadata?: unknown }[];
    expect(messages.at(-1)?.metadata).toEqual({ attachments, mentions });
  });

  it("waits for a host action too, and sends what it asked", async () => {
    const { el, server } = await stoppedChat();
    server.starts.push(heldBy(), () => sse(finishedRun("r9", "approved")));
    void el.run({ forwardedProps: { action: "approve" } });
    await vi.advanceTimersByTimeAsync(300);
    await settle();

    expect(server.starts_()[2]?.["forwardedProps"]).toEqual({ action: "approve", detach: true });
    expect(replays(server)).toEqual([]);
    expect(transcriptText(el)).toContain("approved");
  });

  it("holds a second message in the queue, sent once the first was answered", async () => {
    const { el, server, store } = await waitingChat();
    type(el, "And a third");
    await vi.advanceTimersByTimeAsync(20);
    expect(chips(el)).toEqual(["And a third"]);
    server.starts.push(
      () => sse(finishedRun("r9", "a fresh answer")),
      () => sse(finishedRun("r10", "the third answer")),
    );
    await vi.advanceTimersByTimeAsync(300);
    await settle();

    expect(server.starts_().slice(1).map(lastUserTurn)).toEqual([
      "And another thing",
      "And another thing",
      "And a third",
    ]);
    expect(sent(server)).toEqual([...BOTH, "And a third"]);
    expect(await stored(store)).toEqual([...BOTH, "And a third"]);
    expect(chips(el)).toEqual([]);
  });

  it("joins the run and queues the message when the server never lets go", async () => {
    const { el, server } = await stoppedChat();
    server.starts.push(...Array.from({ length: 19 }, () => heldBy()));
    composerSend(el, "And another thing");
    await vi.advanceTimersByTimeAsync(29_900);
    expect(server.starts_()).toHaveLength(19);
    expect(replays(server)).toEqual([]);

    let replay: ReturnType<typeof live> | undefined;
    server.replays.push((init) => {
      replay = live(init, recorded.liveUntilDetach);
      return replay.response;
    });
    await vi.advanceTimersByTimeAsync(2_000);
    await settle();
    expect(server.starts_()).toHaveLength(20);
    expect(replays(server)).toHaveLength(1);
    expect(chips(el)).toEqual(["And another thing"]);

    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    replay?.push(recorded.replayFromStart.slice(recorded.liveUntilDetach.length));
    replay?.end();
    await settle();
    expect(server.starts_()).toHaveLength(21);
    expect(sent(server)).toEqual(BOTH);
    expect(transcriptText(el)).toContain("a fresh answer");
    expect(failedText(el)).toBe("");
  });

  it("does not wait again for a stopped run it has since joined to its end", async () => {
    const { el, server } = await stoppedChat();
    server.starts.push(...Array.from({ length: 19 }, () => heldBy()));
    server.replays.push(() => sse(recorded.replayFromStart));
    composerSend(el, "And another thing");
    await vi.advanceTimersByTimeAsync(29_900);
    server.starts.push(heldBy(), heldBy());
    await vi.advanceTimersByTimeAsync(2_500);

    expect(server.starts_()).toHaveLength(22);
    expect(failedText(el)).toContain("the thread has a run in progress");
    expect(drawn(el, "And another thing")).toBe(1);
  });
});

describe("a message refused by a run this chat did not stop", () => {
  it.each<[string, () => Promise<Awaited<ReturnType<typeof stoppedChat>>>]>([
    ["at once", stoppedChat],
    ["after a refusal by the stopped one", waitingChat],
  ])("joins it %s, with the message queued", async (_, chat) => {
    const { el, server } = await chat();
    const before = server.starts_().length;
    server.starts.push(heldBy("r7"), () => sse(finishedRun("r9", "a fresh answer")));
    let replay: ReturnType<typeof live> | undefined;
    server.replays.push((init) => {
      replay = live(init, recorded.liveUntilDetach.replaceAll('"r1"', '"r7"'));
      return replay.response;
    });
    if (before === 1) {
      composerSend(el, "And another thing");
    }
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    expect(replays(server)).toHaveLength(1);
    expect(chips(el)).toEqual(["And another thing"]);
    expect(server.starts_()).toHaveLength(before + 1);

    replay?.push(finishedRun("r7", "theirs").slice(finishedRun("r7", "").indexOf("\n\n") + 2));
    replay?.end();
    await settle();
    expect(sent(server).filter((content) => content === "And another thing")).toHaveLength(1);
    expect(transcriptText(el)).toContain("a fresh answer");
  });
});

describe("a Stop while a message waits for the stopped run", () => {
  it.each<[string, (el: AgUiChat) => void]>([
    ["the button", pressStop],
    ["Escape", (el) => pressKey(el, "Escape")],
  ])("by %s ends the wait at once and leaves the message in the thread", async (_, stop) => {
    const { el, server, store } = await waitingChat();
    stop(el);
    await vi.advanceTimersByTimeAsync(20);

    expect(el.running).toBe(false);
    expect(button(el)).toBe("Send");
    expect(chips(el)).toEqual([]);
    expect(drawn(el, "And another thing")).toBe(1);
    expect(stoppedNotes(el)).toBe(2);
    expect(await stored(store)).toEqual(BOTH);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(server.starts_()).toHaveLength(2);
    expect(replays(server)).toEqual([]);
  });

  it("leaves what a Stop before the first token of an answer leaves", async () => {
    const { el, server, store } = await stoppedChat();
    server.starts.push((init) => live(init, "").response);
    composerSend(el, "And another thing");
    await settle();
    pressStop(el);
    await settle();

    expect(drawn(el, "And another thing")).toBe(1);
    expect(stoppedNotes(el)).toBe(2);
    expect(await stored(store)).toEqual(BOTH);
    expect(chips(el)).toEqual([]);
  });

  it("does not have the next message join the run either", async () => {
    const { el, server } = await waitingChat();
    pressStop(el);
    await settle();
    server.starts.push(heldBy(), () => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, "And a third");
    await vi.advanceTimersByTimeAsync(300);
    await settle();

    expect(replays(server)).toEqual([]);
    expect(sent(server)).toEqual([...BOTH, "And a third"]);
    expect(transcriptText(el)).toContain("a fresh answer");
  });
});

const move = (el: AgUiChat): void => {
  el.remove();
  document.body.append(el);
};

describe("a chat left while a message waits for the stopped run", () => {
  it.each<[string, (el: AgUiChat) => unknown]>([
    ["a thread switch", (el) => el.switchThread("t2")],
    ["New chat", (el) => el.newChat()],
    ["reload()", (el) => el.reload()],
    ["its removal", (el) => el.remove()],
  ])("by %s keeps the message in the thread a client-side store holds", async (_, leave) => {
    const { el, server, store } = await waitingChat();
    void leave(el);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(server.starts_()).toHaveLength(2);
    expect(el.running).toBe(false);
    expect(await stored(store)).toEqual(BOTH);
    expect(composed(el)).toBe("");
    el.remove();
    const next = mount({ "data-detach-runs": "" }, store);
    await next.el.switchThread("t1");
    await settle();
    expect(drawn(next.el, "And another thing")).toBe(1);
    next.server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    void next.el.retryLastTurn();
    await settle();
    expect(sent(next.server)).toEqual(BOTH);
  });

  it.each<[string, (el: AgUiChat) => unknown]>([
    ["a thread switch", (el) => el.switchThread("t2")],
    ["New chat", (el) => el.newChat()],
    ["reload()", (el) => el.reload()],
    ["a move in the page", move],
  ])(
    "by %s puts the message back in the composer when the server holds the thread",
    async (_, leave) => {
      const { el, server } = await waitingServerChat();
      void leave(el);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(server.starts_()).toHaveLength(2);
      expect(replays(server)).toEqual([]);
      expect(el.running).toBe(false);
      expect(drawn(el, "And another thing")).toBe(0);
      expect(composed(el)).toBe("And another thing");
    },
  );

  it("puts the message ahead of what was typed since, with its mentions", async () => {
    const { el, server } = await waitingServerChat();
    pressStop(el);
    await settle();
    server.starts.push(heldBy());
    const ada = { kind: "user", id: "7", text: "@Ada", label: "Ada" };
    void el.sendMessage("Ask @Ada", { mentions: [ada] });
    await vi.advanceTimersByTimeAsync(100);
    const input = shadow(el).querySelector("textarea") as HTMLTextAreaElement;
    input.value = "Then the rest";
    el.newChat();
    await settle();

    expect(composed(el)).toBe("Ask @Ada\n\nThen the rest");
    server.starts.push(() => sse(finishedRun("r9", "an answer", String(el.threadId))));
    pressKey(el, "Enter");
    await settle();
    const messages = server.starts_().at(-1)?.["messages"] as { metadata?: unknown }[];
    expect(messages[0]?.metadata).toEqual({ mentions: [ada] });
  });

  it("keeps the mentions of a draft it puts the message ahead of", async () => {
    const { el, server } = await waitingServerChat();
    const mention = (name: string) => ({ kind: "user", id: name, text: `@${name}`, label: name });
    pressStop(el);
    await settle();
    const refuse = async (name: string): Promise<void> => {
      server.starts.push(heldBy());
      void el.sendMessage(`Ask @${name}`, { mentions: [mention(name)] });
      await vi.advanceTimersByTimeAsync(100);
      void el.reload();
      await settle();
    };
    await refuse("Ada");
    await refuse("Bob");
    expect(composed(el)).toBe("Ask @Bob\n\nAsk @Ada");
    server.starts.push(() => sse(finishedRun("r9", "an answer")));
    pressKey(el, "Enter");
    await settle();

    const messages = server.starts_().at(-1)?.["messages"] as { metadata?: unknown }[];
    expect(messages.at(-1)?.metadata).toEqual({ mentions: [mention("Bob"), mention("Ada")] });
  });

  it("puts nothing back for the next person, who did not write it", async () => {
    quietAgentErrors();
    const { el, server } = mount({ "data-detach-runs": "", "user-key": "ada" });
    await el.switchThread("t1");
    await startLiveRun(el, server);
    pressStop(el);
    await settle();
    await waiting({ el, server });
    el.setAttribute("user-key", "bob");
    await settle();

    expect(composed(el)).toBe("");
    expect(transcriptText(el)).not.toContain("And another thing");
  });

  it("puts nothing back for a host action, which has no words", async () => {
    const { el, server } = await waitingServerChat();
    pressStop(el);
    await settle();
    server.starts.push(() => sse(finishedRun("r9", "an answer")));
    await el.sendMessage("Go on");
    await settle();
    server.starts.push((init) => live(init, "").response);
    void el.run({ forwardedProps: { action: "approve" } });
    await settle();
    pressStop(el);
    await settle();
    server.starts.push(heldBy(String(server.starts_().at(-1)?.["runId"])));
    void el.run({ forwardedProps: { action: "approve" } });
    await vi.advanceTimersByTimeAsync(100);
    expect(el.running).toBe(true);
    el.newChat();
    await settle();

    expect(composed(el)).toBe("");
  });

  it("puts nothing back for a message of files alone", async () => {
    const { el, server } = await waitingServerChat();
    pressStop(el);
    await settle();
    server.starts.push(heldBy());
    void el.sendMessage("", [PLAN]);
    await vi.advanceTimersByTimeAsync(100);
    const input = shadow(el).querySelector("textarea") as HTMLTextAreaElement;
    input.value = "A draft";
    el.newChat();
    await settle();

    expect(composed(el)).toBe("A draft");
  });

  it.each<[string, (el: AgUiChat) => unknown]>([
    ["New chat", (el) => el.newChat()],
    ["a move in the page", move],
  ])("puts the files of a message back in the tray by %s", async (_, leave) => {
    const { el, server } = await waitingServerChat({
      "data-detach-runs": "",
      "data-attachments-url": "/uploads/",
    });
    pressStop(el);
    await settle();
    server.starts.push(heldBy());
    void el.sendMessage("Read it", [PLAN]);
    await vi.advanceTimersByTimeAsync(100);
    void leave(el);
    await settle();
    await settleChunks();

    expect(composed(el)).toBe("Read it");
    expect(shadow(el).querySelector(".attachment-tray")?.textContent).toContain("plan.pdf");
  });

  it("puts nothing back that was taken off the queue of the run joined instead", async () => {
    const { el, server } = await waitingServerChat();
    server.starts.push(heldBy("r7"));
    server.replays.push((init) => live(init, "").response);
    await vi.advanceTimersByTimeAsync(300);
    shadow(el).querySelector<HTMLButtonElement>(".queued-chip")?.click();
    expect(chips(el)).toEqual([]);
    el.newChat();
    await settle();

    expect(composed(el)).toBe("");
  });

  it("puts nothing back once the message was stopped, or its run started", async () => {
    const { el, server } = await waitingServerChat();
    pressStop(el);
    expect(composed(el)).toBe("");
    await settle();
    server.starts.push(heldBy(), (init) => live(init, recorded.liveUntilDetach).response);
    composerSend(el, "And a third");
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    el.newChat();
    await settle();

    expect(composed(el)).toBe("");
  });
});

describe("a message that resumes a checkpoint", () => {
  /** Resume the checkpoint `c1` of `t1` with `text`, answered as any start is. */
  async function resume(el: AgUiChat, server: Server, text: string): Promise<void> {
    const row = { run_id: "c1", thread_id: "t1", parent_run_id: null, continuable: true };
    const runs = [{ ...row, started_at: "2026-07-27T12:00:00+00:00" }];
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      return url === "/agent/runs/"
        ? Promise.resolve(json(200, { runs }))
        : server.handle(url === "/agent/resume/c1/" ? "/agent/" : url, init);
    });
    el.openCheckpoints();
    await settle();
    (shadow(el).querySelector("textarea") as HTMLTextAreaElement).value = text;
    shadow(el).querySelector<HTMLButtonElement>(".checkpoint-resume")?.click();
    await settle();
  }

  async function resumable() {
    quietAgentErrors();
    const chat = mount({ "data-detach-runs": "", "data-runs-url": "/agent/runs/" });
    await chat.el.switchThread("t1");
    return chat;
  }

  it("is a run whose Stop the next message waits for", async () => {
    const { el, server } = await resumable();
    server.starts.push((init) => live(init, recorded.liveUntilDetach).response);
    await resume(el, server, "Go on from there");
    expect(el.running).toBe(true);
    pressStop(el);
    await settle();
    server.starts.push(heldBy(), () => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, "And another thing");
    await vi.advanceTimersByTimeAsync(300);
    await settle();

    expect(replays(server)).toEqual([]);
    expect(transcriptText(el)).toContain("a fresh answer");
  });

  it("goes back into the composer when the chat is left while it waits", async () => {
    const { el, server } = await resumable();
    await startLiveRun(el, server);
    pressStop(el);
    await settle();
    server.starts.push(heldBy());
    await resume(el, server, "Go on from there");
    expect(server.starts_()).toHaveLength(2);
    expect(el.running).toBe(true);
    el.newChat();
    await settle();

    expect(composed(el)).toBe("Go on from there");
  });
});

describe("a wait for the stopped run that fails", () => {
  it.each<[string, () => Response]>([
    ["a refusal of another kind", () => json(503, { error: "down" })],
    [
      "a lost connection",
      () => {
        throw new TypeError("Failed to fetch");
      },
    ],
  ])("with %s is an error whose Retry sends the message", async (_, answer) => {
    const { el, server, store } = await waitingChat();
    server.starts.push(answer);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(server.starts_()).toHaveLength(3);
    expect(el.running).toBe(false);
    expect(failedText(el)).not.toBe("");
    expect(drawn(el, "And another thing")).toBe(1);
    expect(await stored(store)).toEqual(BOTH);
    server.starts.push(heldBy(), () => sse(finishedRun("r9", "a fresh answer")));
    shadow(el).querySelector<HTMLButtonElement>(".message-action--retry")?.click();
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    expect(replays(server)).toEqual([]);
    expect(sent(server)).toEqual(BOTH);
    expect(transcriptText(el)).toContain("a fresh answer");
  });
});
