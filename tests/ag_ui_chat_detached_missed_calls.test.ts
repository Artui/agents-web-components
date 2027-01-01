/** A call that a run's end and the event for missed calls could both list. */

import { describe, expect, it, vi } from "vitest";
import { MISSED_CALLS_EVENT, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { MissedCallsDetail } from "../src/core/events/missed_calls_detail.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import resumed from "./fixtures/resumed_run.json";
import { emailButton, stand } from "./helpers/detached_approvals.js";
import {
  mount,
  quietAgentErrors,
  settle,
  shadow,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import { finishedRun, json, type Live, live, type Server, sse } from "./helpers/detached_server.js";
import { approveButton, check, loads } from "./helpers/detached_threads.js";

useDetachedChat();

describe("a call that a run's end and the event for missed calls could both list", () => {
  /** Up to the frame before `id`, and the rest: call-3's result is frame 8. */
  function replayCut(id: number): [string, string] {
    const at = resumed.resumedReplay.indexOf(`id: ${id}\n`);
    return [resumed.resumedReplay.slice(0, at), resumed.resumedReplay.slice(at)];
  }

  /** What the page hears of `el`, in order: each event's kind and the calls it lists. */
  function heardBy(el: AgUiChat, heard: string[] = []): string[] {
    el.addEventListener(RUN_FINISHED_EVENT, (event) => {
      const { outcome, tools } = (event as CustomEvent<RunFinishedDetail>).detail;
      heard.push(`${outcome}: ${tools.map(({ name }) => name).join(" ")}`);
    });
    el.addEventListener(MISSED_CALLS_EVENT, (event) => {
      const { tools } = (event as CustomEvent<MissedCallsDetail>).detail;
      heard.push(`missed: ${tools.map(({ name }) => name).join(" ")}`);
    });
    return heard;
  }

  /** A chat following the resumed run, held just before frame `id`. */
  async function joinedUpTo(
    id: number,
    attrs: Record<string, string> = { "data-detach-runs": "" },
  ): Promise<{ el: AgUiChat; server: Server; heard: string[]; replay: () => Live }> {
    const { el, server } = mount(attrs);
    const heard = heardBy(el);
    stand(server, resumed.running);
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, replayCut(id)[0]);
      return replay.response;
    });
    await el.switchThread("t4");
    await settle();
    expect(el.running).toBe(true);
    return { el, server, heard, replay: () => replay as Live };
  }

  /** The run goes on to its end, and its log is replayed from the start to whoever joins it. */
  function goesOnToItsEnd(server: Server): void {
    server.replays.push(() => {
      stand(server, resumed.after);
      return sse(resumed.resumedReplay);
    });
  }

  /** The page is loaded again: a new element, with the storage the tab had at that moment. */
  async function reload(el: AgUiChat, heard: string[]): Promise<AgUiChat> {
    const stored = Object.entries(sessionStorage);
    const next = el.cloneNode() as AgUiChat;
    vi.spyOn(el, "dispatchEvent").mockReturnValue(true);
    el.remove();
    await settle();
    sessionStorage.clear();
    for (const [key, value] of stored) {
      sessionStorage.setItem(key, value);
    }
    heardBy(next, heard);
    document.body.appendChild(next);
    await settle();
    return next;
  }

  const EARLIER = "missed: add_note delete_invoice";

  it("is listed once when its thread is left and opened again while the run goes on", async () => {
    const { el, server, heard } = await joinedUpTo(9);
    await el.switchThread("t2");
    await settle();
    goesOnToItsEnd(server);
    await el.switchThread("t4");
    await settle();

    expect(heard).toEqual(["stopped: send_receipt", EARLIER, "completed: "]);
    const cards = [...shadow(el).querySelectorAll("[data-tool-name]")];
    expect(cards.map((card) => card.getAttribute("data-tool-name"))).toEqual([
      "look_up",
      "add_note",
      "delete_invoice",
      "send_receipt",
    ]);
  });

  it("is drawn again as the live one, with the reasoning before it over", async () => {
    const { el, server } = await joinedUpTo(9);
    await el.switchThread("t2");
    await settle();
    const thinks = [
      { type: "REASONING_START", messageId: "think" },
      { type: "REASONING_MESSAGE_START", messageId: "think", role: "reasoning" },
      { type: "REASONING_MESSAGE_CONTENT", messageId: "think", delta: "The receipt is next." },
    ];
    const [first, rest] = replayCut(2);
    const thought = thinks.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
    const upTo = rest.slice(0, rest.indexOf("id: 8\n"));
    server.replays.push((init) => live(init, first + thought + upTo).response);
    await el.switchThread("t4");
    await settle();

    const root = shadow(el);
    expect(root.querySelector('[data-tool-name="send_receipt"]')).not.toBeNull();
    expect(root.querySelector(".thoughts")?.hasAttribute("data-streaming")).toBe(false);
    expect(root.querySelector(".pending")).toBeNull();
  });

  it("is drawn from its start as the live one, filled in, and not listed again", async () => {
    const { el, server, heard } = await joinedUpTo(9);
    await el.switchThread("t2");
    await settle();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, replayCut(7)[0]);
      return replay.response;
    });
    await el.switchThread("t4");
    await settle();
    const cards = (): Element[] => [
      ...shadow(el).querySelectorAll('[data-tool-name="send_receipt"]'),
    ];
    expect(cards()).toHaveLength(1);
    const early = cards()[0];
    expect(early?.hasAttribute("data-preparing")).toBe(true);
    stand(server, resumed.after);
    replay?.push(replayCut(7)[1]);
    replay?.end();
    await settle();

    expect(cards()).toEqual([early]);
    expect(early?.hasAttribute("data-preparing")).toBe(false);
    expect(early?.getAttribute("data-status")).toBe("done");
    expect(early?.querySelector(".tool-call-section--args")?.textContent).toContain("invoice-7");
    expect(heard).toEqual(["stopped: send_receipt", EARLIER, "completed: "]);
  });

  it("is not listed when the thread was left before its arguments were there, and is once it ran", async () => {
    const { el, server, heard } = await joinedUpTo(7);
    expect(shadow(el).querySelectorAll("[data-preparing]")).toHaveLength(1);
    await el.switchThread("t2");
    await settle();
    expect(heard).toEqual(["stopped: ", EARLIER]);
    goesOnToItsEnd(server);
    await el.switchThread("t4");
    await settle();

    expect(heard.slice(2)).toEqual(["completed: send_receipt"]);
  });

  it("is listed once when the element is taken out and put back while the run goes on", async () => {
    const { el, server, heard } = await joinedUpTo(9);
    el.remove();
    await settle();
    goesOnToItsEnd(server);
    document.body.appendChild(el);
    await settle();

    expect(heard).toEqual(["stopped: send_receipt", EARLIER, "completed: "]);
  });

  it("is listed once when the page is loaded again before the run's end", async () => {
    const { el, server, heard } = await joinedUpTo(9);
    goesOnToItsEnd(server);
    await reload(el, heard);

    expect(heard).toEqual(["completed: send_receipt", EARLIER]);
  });

  it("is listed once when the page is loaded again after the chat lost the run", async () => {
    quietAgentErrors();
    const { el, server, heard, replay } = await joinedUpTo(9);
    replay().end();
    await settle();
    goesOnToItsEnd(server);
    await reload(el, heard);

    expect(heard).toEqual(["failed: send_receipt", EARLIER, "completed: "]);
  });

  it("is listed once when the page is loaded again while the run waits", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.parked);
    await el.switchThread("t4");
    await settle();
    expect(heard).toEqual(["missed: add_note"]);
    const next = await reload(el, heard);
    expect(approveButton(next)).not.toBeNull();
    expect(heard).toEqual(["missed: add_note"]);

    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(next)?.click();
    await settle();
    expect(heard.slice(1)).toEqual(["completed: send_receipt", "missed: delete_invoice"]);
  });

  it("is listed when the run made it after the chat lost its stream part way", async () => {
    quietAgentErrors();
    const { el, server, heard, replay } = await joinedUpTo(5);
    replay().end();
    await settle();
    expect(heard).toEqual(["failed: ", EARLIER]);
    await check();
    expect(heard).toHaveLength(2);
    stand(server, resumed.after);
    await check();
    await check();

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(heard).toEqual(["failed: ", EARLIER, "missed: send_receipt"]);
  });

  it("is listed again once it ran, when a run cut off listed it while it was open", async () => {
    quietAgentErrors();
    const { server, heard, replay } = await joinedUpTo(8);
    replay().end();
    await settle();
    stand(server, resumed.after);
    await check();

    expect(heard).toEqual(["failed: send_receipt", EARLIER, "missed: send_receipt"]);
  });

  it("is listed again when the chat lost its own run on it, and joined the one that went on", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.before);
    await el.switchThread("t4");
    await settle();
    const { parkedRun } = resumed;
    server.starts.push(() =>
      sse(parkedRun.slice(0, parkedRun.indexOf('data: {"type":"TOOL_CALL_RESULT"'))),
    );
    void el.sendMessage("Please delete invoice 7");
    await settle();
    expect(heard).toEqual(["failed: add_note"]);
    stand(server, resumed.running);
    goesOnToItsEnd(server);
    await check();

    expect(heard.slice(1)).toEqual(["completed: send_receipt", EARLIER]);
  });

  it.each([
    ["as its thread was opened", 0],
    ["by a check, its thread opened with no word of it", 1],
  ])(
    "is listed when it ran before a wait answered elsewhere, of a run joined %s",
    async (_, unknown) => {
      const { el, server } = mount();
      const heard = heardBy(el);
      stand(server, resumed.running);
      const { parkedRun } = resumed;
      // The recorded wait, as the resumed run's own.
      const waits = parkedRun
        .slice(
          parkedRun.indexOf('data: {"type":"TOOL_CALL_START","timestamp":0,"toolCallId":"call-2"'),
        )
        .replaceAll("call-2", "call-9")
        .replaceAll("delete_invoice", "send_email")
        .replaceAll("id-6", "id-8")
        .replaceAll('"r7"', '"r8"');
      server.replays.push(() => sse(replayCut(5)[0] + waits));
      server.probeAnswers.push(...Array.from({ length: unknown }, () => () => json(503, {})));
      await el.switchThread("t4");
      await settle();
      await check();
      expect(emailButton(el)).not.toBeNull();
      stand(server, resumed.after);
      server.pages.set("t4", { ...resumed.after.page.body, run_id: "r9" });
      await check();

      expect(emailButton(el)).toBeNull();
      expect(heard).toEqual(["completed: send_receipt", EARLIER]);
    },
  );

  it("is listed again once it ran, when leaving its thread listed it while it was open", async () => {
    const { el, server, heard } = await joinedUpTo(8);
    await el.switchThread("t2");
    await settle();
    goesOnToItsEnd(server);
    await el.switchThread("t4");
    await settle();

    expect(heard).toEqual(["stopped: send_receipt", EARLIER, "completed: send_receipt"]);
  });

  it("is not drawn in the thread opened since by a stream that outlived its own", async () => {
    const { el, server } = await joinedUpTo(9);
    await el.switchThread("t2");
    await settle();
    let replay: Live | undefined;
    server.replays.push(() => {
      // No signal, so leaving the thread does not end it.
      replay = live(undefined, replayCut(5)[0]);
      return replay.response;
    });
    await el.switchThread("t4");
    await settle();
    await el.switchThread("t2");
    await settle();
    replay?.push(replayCut(5)[1]);
    replay?.end();
    await settle();

    expect(shadow(el).querySelectorAll("[data-tool-name]")).toHaveLength(0);
  });

  it("is listed when the thread was opened with no word of its run, which is found going", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.running);
    server.probeAnswers.push(() => json(503, {}));
    await el.switchThread("t4");
    await settle();
    expect(heard).toEqual([]);
    goesOnToItsEnd(server);
    await check();

    expect(heard).toEqual(["completed: send_receipt", EARLIER]);
  });

  it("is in no event when the thread was opened with no word of its run, which is found over", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.after);
    server.probeAnswers.push(() => json(503, {}));
    await el.switchThread("t4");
    await settle();
    await check();

    expect(loads(server)).toBe(2);
    expect(heard).toEqual([]);
  });

  it("is in no event when a Retry follows a turn that came after it", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.after);
    await el.switchThread("t4");
    await settle();
    server.starts.push(() => sse(finishedRun("r9", "Not this time.", "t4")));
    expect(await el.retryLastTurn()).toBe(true);
    await settle();

    expect(heard).toEqual(["completed: "]);
  });

  it("is in no event when a run with no turn of a person's follows the one that made it", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.before);
    await el.switchThread("t4");
    await settle();
    server.starts.push(() => sse(finishedRun("r9", "All closed.", "t4")));
    await el.run({ forwardedProps: { action: "close" } });
    await settle();

    expect(heard).toEqual(["completed: "]);
  });

  it("is in no event when its run ended before the thread was opened", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.after);
    await el.switchThread("t4");
    await settle();
    await check();
    server.starts.push(() => sse(finishedRun("r9", "anything else?", "t4")));
    await el.sendMessage("Thanks");
    await settle();

    expect(heard).toEqual(["completed: "]);
  });

  describe("when the person signed in changes", () => {
    /** A chat of `ada`'s whose page was told of the call made before the wait. */
    async function told(attrs: Record<string, string>): Promise<{
      el: AgUiChat;
      server: Server;
      heard: string[];
    }> {
      const { el, server } = mount({ "data-detach-runs": "", ...attrs });
      const heard = heardBy(el);
      stand(server, resumed.parked);
      await el.switchThread("t4");
      await settle();
      expect(heard).toEqual(["missed: add_note"]);
      heard.length = 0;
      return { el, server, heard };
    }

    const kept = (): [string, string][] =>
      Object.entries(sessionStorage).filter(([key]) => key.includes("told-calls"));

    it("hides none from the next one, and keeps none of the last one's", async () => {
      const { el, heard } = await told({ "user-key": "ada" });
      expect(kept()).toHaveLength(1);
      el.setAttribute("user-key", "grace");
      await settle();
      expect(kept()).toEqual([]);
      heard.length = 0;
      await el.switchThread("t4");
      await settle();

      expect(heard).toEqual(["missed: add_note"]);
      expect(kept().map(([key]) => key)).toEqual([expect.stringContaining("#grace")]);
    });

    it("hides none from someone else the page is loaded for", async () => {
      const { el, heard } = await told({ "user-key": "ada" });
      const other = el.cloneNode() as AgUiChat;
      el.remove();
      await settle();
      other.setAttribute("user-key", "grace");
      heardBy(other, heard);
      heard.length = 0;
      document.body.appendChild(other);
      await other.switchThread("t4");
      await settle();

      expect(heard).toEqual(["missed: add_note"]);
    });

    it("keeps nothing a run of the last one's says once the next one is there", async () => {
      const { el, server, heard } = await joinedUpTo(9, {
        "data-detach-runs": "",
        "user-key": "ada",
      });
      server.running.clear();
      server.stored.clear();
      el.setAttribute("user-key", "grace");
      await settle();

      expect(heard).toEqual(["stopped: send_receipt", EARLIER]);
      expect(kept()).toEqual([]);
    });

    it("lists none twice to someone whose key came after the page", async () => {
      const { el, heard } = await told({});
      el.setAttribute("user-key", "ada");
      await el.switchThread("t4");
      await settle();
      expect(approveButton(el)).not.toBeNull();
      expect(heard).toEqual([]);
      expect(kept().map(([key]) => key)).toEqual([expect.stringContaining("#ada")]);

      // The same again: the page is loaded without the key, which then comes.
      const next = el.cloneNode() as AgUiChat;
      next.removeAttribute("user-key");
      el.remove();
      await settle();
      heardBy(next, heard);
      document.body.appendChild(next);
      await settle();
      heard.length = 0;
      next.setAttribute("user-key", "ada");
      await next.switchThread("t4");
      await settle();
      expect(approveButton(next)).not.toBeNull();
      expect(heard).toEqual([]);
    });
  });
});
