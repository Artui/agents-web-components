/** A run the server starts and ends between two looks at the thread on screen. */

import { describe, expect, it, vi } from "vitest";
import { RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { SessionStorageStore } from "../src/core/conversation_store.js";
import type { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import recorded from "./fixtures/detached_runs.json";
import listedRows from "./fixtures/thread_status.json";
import {
  composerSend,
  failedText,
  mount,
  quietAgentErrors,
  replays,
  settle,
  shadow,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import { finishedRun, json, type Server, sse } from "./helpers/detached_server.js";
import {
  approveButton,
  check,
  count,
  endServerRun,
  finishes,
  idleRow,
  listRow,
  loads,
  parkedRow,
  parkOnApproval,
  poll,
  SERVER_RUN_PAGE,
  screen,
} from "./helpers/detached_threads.js";
import { MentionsServer } from "./helpers/mentions_server.js";

useDetachedChat();

/** The three ways a chat follows, each with a check of the open thread that a test asks for. */
const FOLLOWING = [
  {
    by: "data-thread-status",
    attrs: { "data-detach-runs": "", "data-thread-status": "stream" },
    look: async (server: Server, at: number): Promise<void> => {
      listRow(server, idleRow(at), `e${at}`);
      await settle();
    },
    /** The list the watch hands on next, with the open thread's row as it was. */
    lookAgain: async (server: Server, at: number): Promise<void> => {
      listRow(server, idleRow(at), `e${at}-again`);
      await settle();
    },
    lookParked: async (server: Server, at: number): Promise<void> => {
      listRow(server, parkedRow("t4"), `p${at}`);
      await settle();
    },
    lookRunning: async (server: Server, at: number): Promise<void> => {
      listRow(server, { ...idleRow(at), status: "running" }, `r${at}`);
      await settle();
    },
  },
  {
    by: "data-poll-runs",
    attrs: { "data-detach-runs": "", "data-poll-runs": "" },
    look: poll,
    lookAgain: poll,
    lookParked: poll,
    lookRunning: poll,
  },
  {
    by: "checkRuns()",
    attrs: { "data-detach-runs": "" },
    look: check,
    lookAgain: check,
    lookParked: check,
    lookRunning: check,
  },
];

/** A call a run made on `t4` and its answer, in the shape the recorded history holds one. */
function storeCall(server: Server, id: string, name: string, args = "{}"): void {
  const [, turn] = listedRows.approvalHistory;
  const [call] = turn?.toolCalls ?? [];
  server.stored.set("t4", [
    ...(server.stored.get("t4") ?? []),
    {
      ...turn,
      id: `m-${id}`,
      toolCalls: [{ ...call, id, function: { name, arguments: args } }],
    },
    { id: `t-${id}`, role: "tool", toolCallId: id, content: "done" },
  ]);
}

describe.each(FOLLOWING)(
  "a run the server starts and ends between two checks, under $by",
  (way) => {
    /** A chat showing `t4` on the run it was opened on, `r6`, over. */
    async function opened(
      attrs: Record<string, string> = {},
      mentions?: MentionsServer,
    ): Promise<{ el: AgUiChat; server: Server }> {
      const { el, server } = mount({ ...way.attrs, ...attrs });
      if (mentions !== undefined) {
        vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
          String(url).startsWith("/agent/mentions/")
            ? mentions.fetch(url, init)
            : server.handle(url, init),
        );
      }
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      endServerRun(server, "r6", "the first answer");
      await el.switchThread("t4");
      await settle();
      return { el, server };
    }

    it("is drawn in the open chat, once", async () => {
      const { el, server } = await opened();
      await way.look(server, 1);
      expect(loads(server)).toBe(1);

      endServerRun(server);
      await way.look(server, 2);
      expect(transcriptText(el)).toContain("the first answer");
      expect(transcriptText(el)).toContain("The report is in");
      expect(el.running).toBe(false);

      await way.look(server, 3);
      await way.look(server, 4);
      expect(loads(server)).toBe(2);
      expect(replays(server)).toEqual([]);
    });

    it("is reported as finished once it is drawn, once, with the calls it made", async () => {
      const { el, server } = await opened();
      storeCall(server, "call-early", "early_tool");
      endServerRun(server, "r7", "the second answer");
      await way.look(server, 1);
      el.registerTool({
        name: "open_page",
        description: "",
        parameters: { type: "object", properties: {} },
        handler: () => undefined,
      });
      const heard = finishes(el);
      const drawn: boolean[] = [];
      el.addEventListener(RUN_FINISHED_EVENT, () =>
        drawn.push(transcriptText(el).includes("The report is in")),
      );
      storeCall(server, "call-1", "delete_invoice");
      storeCall(server, "call-2", "open_page");
      storeCall(server, "call-3", "load_capability", '{"id":"billing"}');
      endServerRun(server, "r8");
      await way.look(server, 2);
      await way.look(server, 3);
      await way.look(server, 4);

      expect(heard).toEqual([
        {
          threadId: "t4",
          tools: [
            { name: "delete_invoice", side: "server" },
            { name: "open_page", side: "client" },
          ],
          invalidated: [],
          outcome: "completed",
        },
      ]);
      expect(drawn).toEqual([true]);
    });

    it("is reported as failed when its log says so", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      endServerRun(server);
      server.pages.set("t4", { ...recorded.probeIdle.body, run_id: "r7", status: "failed" });
      await way.look(server, 1);

      expect(heard).toEqual([{ threadId: "t4", tools: [], invalidated: [], outcome: "failed" }]);
    });

    it("is reported on a thread that had no run when it was opened", async () => {
      const { el, server } = mount(way.attrs);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      await el.switchThread("t4");
      await settle();
      const heard = finishes(el);
      endServerRun(server);
      await way.look(server, 1);

      expect(heard).toHaveLength(1);
    });

    it("is not reported when it ended before the thread was opened", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      await way.look(server, 1);
      await way.look(server, 2);

      expect(heard).toEqual([]);
    });

    it("is not reported when it may have ended before, since the log did not answer then", async () => {
      const { el, server } = mount(way.attrs);
      const heard = finishes(el);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      endServerRun(server, "r6", "the first answer");
      server.probeAnswers.push(() => json(503, {}));
      await el.switchThread("t4");
      await settle();
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 1);
      await way.lookAgain(server, 1);
      await way.look(server, 2);
      expect(loads(server)).toBe(3);
      expect(heard).toEqual([]);

      endServerRun(server);
      await way.look(server, 3);
      expect(heard).toHaveLength(1);
    });

    it("is reported after a redraw whose own look at the log went unanswered", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      endServerRun(server);
      const page = server.pages.get("t4");
      server.probeAnswers.push(
        () => json(200, page),
        () => json(503, {}),
      );
      await way.look(server, 1);
      endServerRun(server, "r8", "a later answer");
      await way.look(server, 2);

      expect(transcriptText(el)).toContain("a later answer");
      expect(heard).toHaveLength(2);
    });

    it("is reported by the load that draws it, not by one that is refused", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      endServerRun(server);
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 1);
      expect(heard).toEqual([]);

      await way.lookAgain(server, 1);
      await way.look(server, 2);
      await way.look(server, 3);
      expect(heard).toHaveLength(1);
    });

    it("is not reported when it ended while another thread was open and the way back was cut short", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      el.newChat();
      await settle();
      endServerRun(server);
      let answer!: () => void;
      server.probeHolds.push(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const load = server.holdLoad("t4");
      void el.switchThread("t4");
      await settle();
      server.starts.push(() => sse(finishedRun("r8", "the next answer", "t4")));
      void el.sendMessage("And another");
      void el.stop();
      await settle();
      await way.look(server, 1);
      expect(heard.filter(({ outcome }) => outcome === "completed")).toEqual([]);
      load();
      answer();
      await settle();
    });

    it("is reported once when a look joined it going, lost it, and a later one draws it", async () => {
      quietAgentErrors();
      const { el, server } = await opened();
      const heard = finishes(el);
      server.pages.set("t4", SERVER_RUN_PAGE);
      server.replays.push(() => json(503, {}));
      await way.lookRunning(server, 1);
      endServerRun(server);
      await way.look(server, 2);
      await way.look(server, 3);

      expect(transcriptText(el)).toContain("The report is in");
      expect(heard.map(({ outcome }) => outcome)).toEqual(["failed"]);
    });

    it("is not reported while it is parked on a person", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      parkOnApproval(server);
      await way.lookParked(server, 1);

      expect(approveButton(el)).not.toBeNull();
      expect(heard).toEqual([]);
    });

    it("is reported once when it is the chat's own", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      server.starts.push(() => sse(finishedRun("r8", "the next answer", "t4")));
      composerSend(el, "And another");
      await settle();
      endServerRun(server, "r8", "the next answer");
      await way.look(server, 1);
      await way.look(server, 2);

      expect(heard).toHaveLength(1);
    });

    it("is reported once when the chat joined it going, and a later look finds it over", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      server.pages.set("t4", SERVER_RUN_PAGE);
      server.replays.push(() => sse(finishedRun("r7", "The report is in", "t4")));
      await way.lookRunning(server, 1);
      endServerRun(server);
      await way.look(server, 2);
      await way.look(server, 3);

      expect(transcriptText(el)).toContain("The report is in");
      expect(heard).toHaveLength(1);
    });

    it("is reported once when the chat lost it going and draws it once it is over", async () => {
      quietAgentErrors();
      const { el, server } = mount(way.attrs);
      const heard = finishes(el);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      server.running.add("t4");
      server.pages.set("t4", SERVER_RUN_PAGE);
      server.replays.push(() => json(503, {}));
      await el.switchThread("t4");
      await settle();
      endServerRun(server);
      await way.look(server, 1);
      await way.look(server, 2);
      expect(transcriptText(el)).toContain("The report is in");
      expect(heard.map(({ outcome }) => outcome)).toEqual(["failed"]);
    });

    it("is drawn on a thread no run was known on when it was opened", async () => {
      const { el, server } = mount(way.attrs);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      await el.switchThread("t4");
      await settle();
      endServerRun(server);
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("The report is in");
    });

    it("is not the chat's own finished run, which restores nothing", async () => {
      const { el, server } = await opened();
      server.starts.push(() => sse(finishedRun("r8", "the next answer", "t4")));
      composerSend(el, "And another");
      await settle();
      endServerRun(server, "r8", "the next answer");
      await way.look(server, 1);
      await way.look(server, 2);

      expect(transcriptText(el)).toContain("the next answer");
      expect(loads(server)).toBe(1);
    });

    it.each([
      [
        "the stream said",
        [
          () =>
            sse(
              [
                { type: "RUN_STARTED", threadId: "t4", runId: "r8" },
                { type: "RUN_ERROR", message: "the model is down" },
              ]
                .map((event) => `data: ${JSON.stringify(event)}\n\n`)
                .join(""),
            ),
        ],
      ],
      [
        "came of the round after it",
        [
          () => sse(recorded.toolRound.replaceAll('"t3"', '"t4"')),
          () => json(500, { error: "the model is down" }),
        ],
      ],
    ])("is not the chat's own run whose failure %s, whose notice stays", async (_, starts) => {
      quietAgentErrors();
      const { el, server } = await opened();
      el.registerTool({
        name: "pick_colour",
        description: "Let the person pick a colour.",
        parameters: { type: "object", properties: {} },
        handler: () => "blue",
      });
      server.starts.push(...starts);
      composerSend(el, "And another");
      await settle();
      expect(failedText(el)).toContain("the model is down");
      const own = /"runId":\s*"([^"]+)"/.exec(recorded.toolRound)?.[1] ?? "";
      endServerRun(server, starts.length === 1 ? "r8" : own);
      await way.look(server, 1);

      expect(failedText(el)).toContain("the model is down");
    });

    it("is not the chat's own run that failed before it said it started, whose notice stays", async () => {
      quietAgentErrors();
      const { el, server } = await opened();
      server.starts.push(() => json(500, { error: "no model" }));
      composerSend(el, "And another");
      await settle();
      const sent = String(server.starts_()[0]?.["runId"]);
      server.pages.set("t4", {
        ...recorded.probeIdle.body,
        thread_id: "t4",
        run_id: sent,
        status: "failed",
      });
      expect(failedText(el)).not.toBe("");
      await way.look(server, 1);

      expect(failedText(el)).not.toBe("");
      expect(loads(server)).toBe(1);
    });

    it("is left alone once the person moved on while the server was asked", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      let answer!: () => void;
      server.probeHold = new Promise((resolve) => {
        answer = resolve;
      });
      await way.look(server, 1);
      el.newChat();
      answer();
      await settle();

      expect(loads(server)).toBe(1);
      expect(transcriptText(el)).not.toContain("The report is in");
    });

    it("gives way to a run going by the time it is restored, which is joined", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const pages = [server.pages.get("t4"), { ...SERVER_RUN_PAGE, run_id: "r9" }];
      vi.spyOn(server.pages, "get").mockImplementation(() => pages.shift());
      server.replays.push(() => sse(finishedRun("r9", "a later answer", "t4")));
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("a later answer");
      expect(el.running).toBe(false);
      expect(replays(server).length).toBe(1);
    });

    it("restores nothing on every check when the server names no run", async () => {
      const { server } = await opened();
      server.pages.set("t4", { status: "idle" });
      await way.look(server, 1);
      const loaded = loads(server);
      await way.look(server, 2);
      await way.look(server, 3);

      expect(loaded).toBe(2);
      expect(loads(server)).toBe(loaded);
    });

    it("stays as it is when the load is refused, and is drawn at a later check", async () => {
      const { el, server } = await opened();
      await way.look(server, 1);
      const before = screen(el);
      endServerRun(server);
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 2);

      expect(screen(el)).toBe(before);
      expect(loads(server)).toBe(2);

      await way.lookAgain(server, 2);
      await way.look(server, 3);
      expect(count(el, "The report is in")).toBe(1);
      expect(count(el, "the first answer")).toBe(1);
      expect(loads(server)).toBe(3);
    });

    it("is not replaced by an older copy this tab kept when the load is refused", async () => {
      const { el, server } = await opened();
      server.starts.push(() => sse(finishedRun("r8", "the next answer", "t4")));
      composerSend(el, "And another");
      await settle();
      server.stored.set("t4", [
        ...(server.stored.get("t4") ?? []),
        { id: "u-r8", role: "user", content: "And another" },
        { id: "m-r8", role: "assistant", content: "the next answer" },
      ]);
      endServerRun(server);
      await way.look(server, 1);
      const before = screen(el);
      expect(before).toContain("The report is in");
      endServerRun(server, "r9", "a later answer");
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 2);

      expect(screen(el)).toBe(before);

      await way.look(server, 3);
      expect(count(el, "a later answer")).toBe(1);
      expect(count(el, "The report is in")).toBe(1);
    });

    it("offers a run found parked at a later check when its load is refused", async () => {
      const { el, server } = await opened();
      const before = screen(el);
      parkOnApproval(server);
      server.loadAnswers.push(() => json(503, {}));
      await way.lookParked(server, 1);

      expect(screen(el)).toBe(before);

      await way.lookParked(server, 2);
      await way.lookParked(server, 3);
      expect(approveButton(el)).not.toBeNull();
      expect(loads(server)).toBe(3);
    });

    it("neither joins nor draws again the chat's own run, sent after a Stop dropped one", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const release = server.holdLoad("t4");
      await way.look(server, 1);
      const waiting = el.sendMessage("Never mind");
      await el.stop();
      server.starts.push(() => sse(finishedRun("r9", "the reply", "t4")));
      const sent = el.sendMessage("Instead");
      release();
      await settle();
      expect(await waiting).toBe(false);
      expect(await sent).toBe(true);
      await settle();

      // The server lets go of a run a moment after its stream ends, and lists it running until then.
      const page = { thread_id: "t4", run_id: "r9" };
      server.pages.set("t4", { ...recorded.probeRunning.body, ...page });
      server.replays.push(() => sse(finishedRun("r9", "the reply", "t4")));
      await way.lookRunning(server, 2);
      server.pages.set("t4", { ...recorded.probeIdle.body, ...page });
      await way.look(server, 3);

      expect(server.to("events/").filter(({ url }) => !url.includes("limit=1"))).toEqual([]);
      expect(count(el, "the reply")).toBe(1);
      expect(loads(server)).toBe(2);
    });

    it("settles a send still waiting on the restore a Stop let go of", async () => {
      const { el, server } = await opened();
      await el.switchThread("t1");
      await settle();
      const release = server.holdLoad("t4");
      const switched = el.switchThread("t4");
      await settle();
      const waiting = el.sendMessage("Never mind");
      await el.stop();
      endServerRun(server);
      await way.look(server, 1);
      release();
      await switched;
      await settle();

      expect(await Promise.race([waiting, settle().then(() => "pending")])).toBe(false);
      expect(count(el, "The report is in")).toBe(1);
    });

    it("leaves an open mentions menu open, and the text it completes", async () => {
      const mentions = new MentionsServer();
      const { el, server } = await opened({ "data-mentions-url": "/agent/mentions/" }, mentions);
      const input = shadow(el).querySelector("textarea") as HTMLTextAreaElement;
      const menu = shadow(el).querySelector("#mention-palette") as HTMLElement;
      input.value = "#";
      input.setSelectionRange(1, 1);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(menu.hidden).toBe(false));

      endServerRun(server);
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("The report is in");
      expect(menu.hidden).toBe(false);
      expect(input.value).toBe("#");
    });

    it("sends a turn typed while it loads once, below the new answer", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const release = server.holdLoad("t4");
      await way.look(server, 1);
      server.starts.push(() => sse(finishedRun("r9", "the reply", "t4")));
      composerSend(el, "And another");
      await settle();
      expect(server.starts_()).toHaveLength(0);
      release();
      await settle();

      expect(server.starts_()).toHaveLength(1);
      const text = transcriptText(el);
      expect(text.indexOf("The report is in")).toBeLessThan(text.indexOf("And another"));
      expect(text.indexOf("And another")).toBeLessThan(text.indexOf("the reply"));
    });

    it("sends a turn typed while a load that is refused is out once, under what was there", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const release = server.holdLoad("t4", 503);
      await way.look(server, 1);
      server.starts.push(() => sse(finishedRun("r9", "the reply", "t4")));
      composerSend(el, "And another");
      await settle();
      release();
      await settle();

      expect(server.starts_()).toHaveLength(1);
      const text = transcriptText(el);
      expect(text).toContain("the first answer");
      expect(text.indexOf("the first answer")).toBeLessThan(text.indexOf("And another"));
      expect(count(el, "And another")).toBe(1);
      expect(count(el, "the reply")).toBe(1);
    });

    it.each([
      ["answered", 200],
      ["was refused", 503],
    ])("waits for the run log too, on a load that %s", async (_, status) => {
      const { el, server } = await opened();
      const before = screen(el);
      endServerRun(server);
      let answer!: () => void;
      const held = new Promise<void>((resolve) => {
        answer = resolve;
      });
      // The follower's check is answered, the restore's own probe is not.
      server.probeHolds.push(Promise.resolve(), held);
      const release = server.holdLoad("t4", status);
      release();
      await way.look(server, 1);

      expect(screen(el)).toBe(before);

      answer();
      await settle();
      await way.look(server, 2);
      expect(count(el, "The report is in")).toBe(1);
    });

    it("holds a run sent after that Stop until the load, and posts it with the server's turns", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const release = server.holdLoad("t4");
      await way.look(server, 1);
      const waiting = el.sendMessage("Never mind");
      await el.stop();
      server.starts.push(() => sse(finishedRun("r9", "the reply", "t4")));
      const sent = el.sendMessage("Instead");
      await settle();
      expect(server.starts_()).toEqual([]);

      release();
      expect(await sent).toBe(true);
      await settle();

      expect(await waiting).toBe(false);
      expect(JSON.stringify(server.starts_()[0]?.["messages"])).toContain("The report is in");
      expect(transcriptText(el)).toContain("the reply");
      expect(el.running).toBe(false);
    });

    it("settles a fork this tab kept against what it loads", async () => {
      const { el, server } = await opened();
      const tab = (el.conversationStore as RemoteConversationStore).local as SessionStorageStore;
      tab.saveFork("t4", { run: "r0", first: "the forked turn" });
      endServerRun(server);
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("The report is in");
      expect(tab.loadFork("t4")).toBeNull();
    });

    it("forgets a fork on screen that the tab no longer keeps, as it clears", async () => {
      const { el, server } = await opened();
      const tab = (el.conversationStore as RemoteConversationStore).local as SessionStorageStore;
      // The turn the fork begins with is the thread's first, so it stays a fork.
      tab.saveFork("t4", { run: "r0", first: "u-r6" });
      endServerRun(server);
      await way.look(server, 1);
      tab.saveFork("t4", null);
      endServerRun(server, "r9", "a later answer");
      await way.look(server, 2);
      expect(loads(server)).toBe(3);

      server.starts.push(() => sse(finishedRun("r10", "the reply", "t4")));
      composerSend(el, "And another");
      await settle();

      expect(loads(server)).toBe(3);
    });

    it("builds no fork from the tab for a chat whose load is refused", async () => {
      const { el, server } = await opened();
      const tab = (el.conversationStore as RemoteConversationStore).local as SessionStorageStore;
      tab.saveFork("t4", { run: "r0", first: "u-r6" });
      endServerRun(server);
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 1);
      server.starts.push(() => sse(finishedRun("r10", "the reply", "t4")));
      composerSend(el, "And another");
      await settle();

      expect(server.starts_()).toHaveLength(1);
      expect(loads(server)).toBe(2);
    });

    it("draws a run a restore found going whose replay failed, once it is over", async () => {
      quietAgentErrors();
      const { el, server } = mount(way.attrs);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      server.running.add("t4");
      server.pages.set("t4", SERVER_RUN_PAGE);
      server.replays.push(() => json(503, {}));
      await el.switchThread("t4");
      await settle();
      expect(replays(server)).toHaveLength(1);
      endServerRun(server);
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("The report is in");
    });
  },
);
