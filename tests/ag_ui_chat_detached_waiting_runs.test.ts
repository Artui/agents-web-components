/** A run that waits for an approval, found by a chat that follows its thread. */

import { describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { MissedCallsDetail } from "../src/core/events/missed_calls_detail.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import resumed from "./fixtures/resumed_run.json";
import { emailButton, missed, names, type Standing, stand } from "./helpers/detached_approvals.js";
import {
  lastUserTurn,
  mount,
  quietAgentErrors,
  releaseWait,
  settle,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import {
  finishedRun,
  json,
  type Live,
  live,
  type Server,
  sse,
  THREADS,
} from "./helpers/detached_server.js";
import {
  approveButton,
  check,
  count,
  finishes,
  listRow,
  poll,
} from "./helpers/detached_threads.js";

useDetachedChat();

/** `t4` once the resumed run waits in turn, on a call of its own: the recorded rows, renamed. */
function parkedAgain(): Standing {
  const { row, page, detail } = JSON.parse(
    JSON.stringify(resumed.parked)
      .replaceAll("call-2", "call-9")
      .replaceAll("delete_invoice", "send_email")
      .replaceAll('"r7"', '"r8"'),
  ) as typeof resumed.parked;
  const { messages } = resumed.after.detail.body;
  const answered = messages.findIndex((message) => message.toolCallId === "call-2") + 1;
  const [asked] = detail.body.messages.slice(-1);
  return {
    row: { ...row, updated_at: "2026-01-01T00:00:02.000000+00:00" },
    page,
    detail: {
      ...detail,
      body: {
        ...detail.body,
        messages: [...messages.slice(0, answered), { ...asked, id: "id-8" }],
      },
    },
  } as Standing;
}

/** The ways a chat follows, each looking at the thread as the server now lists it. */
const LOOKING = [
  {
    by: "data-thread-status=stream",
    attrs: { "data-detach-runs": "", "data-thread-status": "stream" },
    look: async (server: Server, etag: string): Promise<void> => {
      listRow(server, server.listing[0], etag);
      await settle();
    },
  },
  {
    by: "data-thread-status=poll",
    attrs: { "data-detach-runs": "", "data-thread-status": "poll" },
    look: poll,
  },
  { by: "data-poll-runs", attrs: { "data-detach-runs": "", "data-poll-runs": "" }, look: poll },
  { by: "checkRuns()", attrs: { "data-detach-runs": "" }, look: check },
];

describe.each(LOOKING)("a run that waits for an approval, under $by", (way) => {
  /** A chat that opened `t4` as it stood at `at`, with what its page has heard since. */
  async function opened(at: Standing): Promise<{
    el: AgUiChat;
    server: Server;
    ends: RunFinishedDetail[];
    calls: MissedCallsDetail[];
  }> {
    const { el, server } = mount(way.attrs);
    const ends = finishes(el);
    const calls = missed(el);
    stand(server, at);
    await el.switchThread("t4");
    await settle();
    return { el, server, ends, calls };
  }

  /** The same, with the run found waiting by a look after the thread was opened at rest. */
  async function foundWaiting(): Promise<Awaited<ReturnType<typeof opened>>> {
    const chat = await opened(resumed.before);
    await way.look(chat.server, "e1");
    stand(chat.server, resumed.parked);
    await way.look(chat.server, "e2");
    expect(approveButton(chat.el)).not.toBeNull();
    return chat;
  }

  it("tells the page what the run did before it waited, once, and not what an ended run did", async () => {
    const { server, ends, calls } = await foundWaiting();
    await way.look(server, "e3");

    expect(calls).toEqual([{ threadId: "t4", tools: [{ name: "add_note", side: "server" }] }]);
    expect(ends).toEqual([]);
  });

  it("tells the page the same of a run already waiting when its thread is opened", async () => {
    const { el, server, ends, calls } = await opened(resumed.parked);
    await way.look(server, "e1");

    expect(approveButton(el)).not.toBeNull();
    expect(names(calls)).toEqual(["add_note"]);
    expect(ends).toEqual([]);
  });

  it("tells the page the same of a run that waits on what this chat cannot offer", async () => {
    const chat = await opened(resumed.before);
    stand(chat.server, resumed.parked);
    chat.server.listing = [{ ...resumed.parked.row, interrupts: [] }];
    await way.look(chat.server, "e1");
    await way.look(chat.server, "e2");

    expect(approveButton(chat.el)).toBeNull();
    expect(chat.el.running).toBe(false);
    expect(names(chat.calls)).toEqual(["add_note"]);
    expect(chat.ends).toEqual([]);
  });

  it("tells the page of the call approved here, beside the run's end", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(el)?.click();
    await settle();
    stand(server, resumed.after);
    await way.look(server, "e3");

    expect(server.starts_()[0]?.["resume"]).toEqual(resumed.resumeSent);
    expect(ends).toEqual([
      {
        threadId: "t4",
        tools: [{ name: "send_receipt", side: "server" }],
        invalidated: [],
        outcome: "completed",
      },
    ]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("takes an approval answered elsewhere off the chat once its run is over", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.after);
    await way.look(server, "e3");
    await way.look(server, "e4");

    expect(approveButton(el)).toBeNull();
    expect(el.running).toBe(false);
    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(transcriptText(el)).not.toContain("Stopped");
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatchObject({ outcome: "completed", tools: [{ name: "send_receipt" }] });
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("follows the run an answer given elsewhere resumed", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.running);
    let replay: Live | undefined;
    const cut = resumed.resumedReplay.indexOf("id: 9\n");
    server.replays.push((init) => {
      replay = live(init, resumed.resumedReplay.slice(0, cut));
      return replay.response;
    });
    await way.look(server, "e3");

    expect(approveButton(el)).toBeNull();
    expect(el.running).toBe(true);
    expect(ends).toEqual([]);
    replay?.push(resumed.resumedReplay.slice(cut));
    replay?.end();
    await settle();
    stand(server, resumed.after);
    await way.look(server, "e4");

    expect(el.running).toBe(false);
    expect(ends).toHaveLength(1);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("keeps the approval while what the run waits on cannot be asked", async () => {
    const { el, server, ends } = await foundWaiting();
    stand(server, resumed.after);
    const answer = server.handle;
    let refuse = true;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
      refuse && url === THREADS && new Headers(init?.headers).get("accept") !== "text/event-stream"
        ? json(503, {})
        : answer(url, init),
    );
    await way.look(server, "e3");
    expect(approveButton(el)).not.toBeNull();
    expect(el.running).toBe(true);
    expect(ends).toEqual([]);

    refuse = false;
    await way.look(server, "e4");
    expect(approveButton(el)).toBeNull();
    expect(ends).toHaveLength(1);
  });

  it("reports one end for a run stopped here after it was approved elsewhere", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.running);
    void el.stop();
    await settle();
    expect(ends).toEqual([{ threadId: "t4", tools: [], invalidated: [], outcome: "stopped" }]);

    await way.look(server, "e3");
    expect(el.running).toBe(false);
    stand(server, resumed.after);
    await way.look(server, "e4");
    await way.look(server, "e5");

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(ends).toHaveLength(1);
    expect(names(calls)).toEqual(["add_note", "delete_invoice", "send_receipt"]);
  });

  it("reports one end when the answer given here comes after one given elsewhere", async () => {
    quietAgentErrors();
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.after);
    const { status, body } = resumed.answeredAfter;
    server.starts.push(() => json(status, body));
    approveButton(el)?.click();
    await settle();
    expect(ends.map(({ outcome }) => outcome)).toEqual(["failed"]);
    await way.look(server, "e3");

    expect(ends).toHaveLength(1);
    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(names(calls)).toEqual(["add_note", "delete_invoice", "send_receipt"]);
  });

  it("takes an approval the chat's own run asked for off the chat, and lists its calls once", async () => {
    const { el, server, ends, calls } = await opened(resumed.before);
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    expect(approveButton(el)).not.toBeNull();
    stand(server, resumed.parked);
    await way.look(server, "e1");
    expect(approveButton(el)).not.toBeNull();
    stand(server, resumed.after);
    await way.look(server, "e2");
    await way.look(server, "e3");

    expect(approveButton(el)).toBeNull();
    expect(el.running).toBe(false);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("lists every call of the chat's own run once when it was the first on its thread", async () => {
    const { el, server } = mount(way.attrs);
    const ends = finishes(el);
    const calls = missed(el);
    await el.switchThread("t4");
    await settle();
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    stand(server, resumed.parked);
    await way.look(server, "e1");
    stand(server, resumed.after);
    // As recorded, without the run before this one.
    const { messages } = resumed.after.detail.body;
    server.stored.set("t4", messages.slice(messages.findIndex(({ id }) => id === "u-r7")));
    await way.look(server, "e2");
    await way.look(server, "e3");

    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("follows the run an answer given elsewhere started, when one given here is refused for it", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.running);
    const { status, body } = resumed.answeredWhileRunning;
    server.starts.push(() => json(status, body));
    server.replays.push(() => {
      stand(server, resumed.after);
      return sse(resumed.resumedReplay);
    });
    approveButton(el)?.click();
    await settle();
    await way.look(server, "e3");

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("does not send the person's turn again when the answer to its approval is refused so", async () => {
    const { el, server, ends, calls } = await opened(resumed.before);
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    stand(server, resumed.running);
    const { status, body } = resumed.answeredWhileRunning;
    server.starts.push(
      () => json(status, body),
      () => sse(finishedRun("r9", "deleted once more", "t4")),
    );
    server.replays.push(() => {
      stand(server, resumed.after);
      return sse(resumed.resumedReplay);
    });
    approveButton(el)?.click();
    await settle();
    await way.look(server, "e1");

    expect(server.starts_()).toHaveLength(2);
    expect(el.running).toBe(false);
    expect(count(el, "Please delete invoice 7")).toBe(1);
    expect(count(el, "the receipt is sent.")).toBe(1);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect([...names(ends), ...names(calls)].sort()).toEqual([
      "add_note",
      "delete_invoice",
      "send_receipt",
    ]);
  });

  it.each([
    ["found waiting", resumed.parked],
    ["of its own", resumed.before],
  ])("sends a later message a run holds up, after an approval of a run %s", async (_, at) => {
    quietAgentErrors();
    const { el, server } = await opened(at);
    if (at === resumed.before) {
      server.starts.push(() => sse(resumed.parkedRun));
      void el.sendMessage("Please delete invoice 7");
      await settle();
    }
    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(el)?.click();
    await settle();
    expect(el.running).toBe(false);
    stand(server, resumed.after);
    const before = server.starts_().length;
    server.starts.push(
      () => json(409, { error: "busy", thread_id: "t4", run_id: "r12" }),
      () => sse(finishedRun("r13", "the next answer", "t4")),
    );
    server.replays.push(() => sse(finishedRun("r12", "a run of the server's", "t4")));
    void el.sendMessage("and now this");
    await settle();
    await releaseWait();

    expect(server.starts_().slice(before).map(lastUserTurn)).toEqual([
      "and now this",
      "and now this",
    ]);
    expect(transcriptText(el)).toContain("the next answer");
  });

  it("goes by the answer given here when one given elsewhere is still being looked for", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.after);
    const load = server.holdLoad("t4");
    await way.look(server, "e3");
    expect(approveButton(el)).not.toBeNull();
    let run: Live | undefined;
    server.starts.push((init) => {
      run = live(init, "");
      return run.response;
    });
    approveButton(el)?.click();
    // The load answers before the run says that it started, with what it had stored by then.
    server.stored.set("t4", resumed.running.detail.body.messages);
    load();
    await settle();
    run?.push(resumed.resumedRun);
    run?.end();
    await settle();
    expect(count(el, "the receipt is sent.")).toBe(1);
    stand(server, resumed.after);
    await way.look(server, "e4");

    expect(count(el, "the receipt is sent.")).toBe(1);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("is drawn to its end when Stop is pressed while its thread loads", async () => {
    const { el, server, ends } = await foundWaiting();
    stand(server, resumed.after);
    const load = server.holdLoad("t4");
    await way.look(server, "e3");
    void el.stop();
    load();
    await settle();

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(ends.map(({ outcome }) => outcome)).toEqual(["stopped"]);
  });

  it("offers the next approval of a run answered elsewhere, which Stop then ends", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, parkedAgain());
    await way.look(server, "e3");
    await way.look(server, "e4");

    expect(approveButton(el)).toBeNull();
    expect(emailButton(el)).not.toBeNull();
    expect(el.running).toBe(true);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
    expect(ends).toEqual([]);
    void el.stop();
    await settle();

    expect(el.running).toBe(false);
    expect(emailButton(el)?.disabled).toBe(true);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["stopped"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("lists what a run found over did at its end alone, and nothing from before it", async () => {
    const { server, ends, calls } = await opened(resumed.before);
    await way.look(server, "e1");
    stand(server, resumed.after);
    await way.look(server, "e2");

    expect(names(ends)).toEqual(["add_note", "delete_invoice", "send_receipt"]);
    expect(calls).toEqual([]);
  });

  it("reports the end of a run that was going when it was found, and over once drawn", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.after);
    server.probeAnswers.push(() => json(200, resumed.running.page.body));
    await way.look(server, "e3");
    await way.look(server, "e4");

    expect(approveButton(el)).toBeNull();
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("reports the end of a run found over when the next one is going once it is drawn", async () => {
    const { el, server, ends } = await foundWaiting();
    stand(server, resumed.after);
    server.probeAnswers.push(() => json(200, resumed.after.page.body));
    server.pages.set("t4", { ...resumed.running.page.body, run_id: "r9" });
    server.replays.push(() => {
      stand(server, resumed.after);
      return sse(finishedRun("r9", "And the next.", "t4"));
    });
    await way.look(server, "e3");

    expect(transcriptText(el)).toContain("And the next.");
    expect(names(ends.slice(0, 1))).toEqual(["send_receipt"]);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed", "completed"]);
  });

  it("sends the answer to that next approval alone", async () => {
    const { el, server } = await foundWaiting();
    stand(server, parkedAgain());
    await way.look(server, "e3");
    server.starts.push(() => sse(finishedRun("r9", "All sent.", "t4")));
    emailButton(el)?.click();
    await settle();

    expect(server.starts_().map((body) => body["resume"])).toEqual([
      [{ interruptId: "int-call-9", status: "resolved", payload: { approved: true } }],
    ]);
    expect(transcriptText(el)).toContain("All sent.");
  });
});
