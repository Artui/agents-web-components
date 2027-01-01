/** A tool call's card from the call's start, over the real `HttpAgent`. */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, MISSED_CALLS_EVENT, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import type { ToolPayload } from "../src/ui/progress/tool_call_card.js";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";
import { type LiveRun, liveRun } from "./helpers/live_run.js";

const STARTED = { type: "RUN_STARTED", threadId: "t", runId: "r" };
const FINISHED = { type: "RUN_FINISHED", threadId: "t", runId: "r" };

const starts = (id: string, name: string, more: object = {}): unknown => ({
  type: "TOOL_CALL_START",
  toolCallId: id,
  toolCallName: name,
  ...more,
});
const writes = (id: string, delta: string): unknown => ({
  type: "TOOL_CALL_ARGS",
  toolCallId: id,
  delta,
});
const ends = (id: string): unknown => ({ type: "TOOL_CALL_END", toolCallId: id });

const wait = async (ms: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
};

const run = (
  events: readonly unknown[],
  attributes: Readonly<Record<string, string>> = {},
  prepare?: (el: AgUiChat) => void,
): Promise<LiveRun> =>
  liveRun(
    (fetch) => vi.stubGlobal("fetch", fetch),
    () => wait(5),
    [STARTED, ...events],
    () => new Response("{}"),
    attributes,
    prepare,
  );

const all = (live: LiveRun, selector: string): HTMLElement[] => [
  ...(live.el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector),
];
const text = (live: LiveRun, selector: string): string | null | undefined =>
  all(live, selector)[0]?.textContent;

/** The one card on screen. */
function card(live: LiveRun): HTMLElement {
  const cards = all(live, ".tool-call");
  expect(cards).toHaveLength(1);
  return cards[0] as HTMLElement;
}

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  document.body.innerHTML = "";
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a tool call's card, from the call's start", () => {
  it("is on screen before the arguments, and is the one they are drawn in", async () => {
    const asked: ToolPayload[] = [];
    const live = await run([starts("c1", "book_room")], { "data-tool-display": "full" }, (el) => {
      el.formatToolPayload = (payload) => {
        asked.push(payload);
        return null;
      };
    });

    const early = card(live);
    expect(early.getAttribute("data-status")).toBe("pending");
    expect(early.getAttribute("data-preparing")).toBe("");
    expect(early.getAttribute("part")).toBe("tool-card tool-card-pending tool-card-preparing");
    expect(text(live, ".tool-call-name")).toBe("Book room");
    expect(text(live, ".tool-call-status")).toBe("preparing...");
    expect(all(live, ".tool-call-section:not([hidden])")).toHaveLength(0);
    await live.stream([writes("c1", '{"room":')]);
    expect(card(live)).toBe(early);
    expect(asked).toEqual([]);

    await live.stream([writes("c1", '"Blue"}'), ends("c1")]);

    expect(card(live)).toBe(early);
    expect(early.hasAttribute("data-preparing")).toBe(false);
    expect(early.getAttribute("part")).toBe("tool-card tool-card-pending");
    expect(text(live, ".tool-call-status")).toBe("running...");
    expect(text(live, ".tool-call-section--args:not([hidden]) pre")).toContain("Blue");
    expect(asked).toEqual([{ kind: "arguments", toolName: "book_room", args: { room: "Blue" } }]);
  });

  it("is left as it is by a start sent again", async () => {
    const live = await run([starts("c1", "book_room"), writes("c1", "{}"), ends("c1")]);
    await live.stream([
      { type: "TOOL_CALL_RESULT", toolCallId: "c1", messageId: "m1", content: "Booked" },
      starts("c1", "book_room"),
    ]);

    expect(card(live).getAttribute("data-status")).toBe("done");
    expect(card(live).hasAttribute("data-preparing")).toBe(false);
  });

  it("says in a step's row that the call is being prepared, and names it from its arguments after", async () => {
    const live = await run([starts("c1", "book_room")], {}, (el) => {
      el.registerTool({
        name: "book_room",
        description: "Book a room",
        parameters: {
          type: "object",
          properties: { room: { type: "string", title: "Which room" } },
          "x-summary": "Book a room",
          "x-summary-template": "Book {room}",
        },
        handler: () => "ok",
      });
    });

    expect(text(live, ".tool-group-label")).toBe("Book a room");
    expect(text(live, ".tool-group-meta")).toBe("preparing...");
    expect(all(live, ".tool-group-head")[0]?.hasAttribute("disabled")).toBe(true);

    await live.stream([writes("c1", '{"room":"Blue"}'), ends("c1")]);

    expect(text(live, ".tool-group-label")).toBe("Book Blue");
    expect(text(live, ".tool-group-meta")).toBe("");
    expect(text(live, ".tool-call-section--args")).toContain("Which room");
    expect(all(live, ".tool-group-head")[0]?.hasAttribute("disabled")).toBe(false);
  });

  it("joins the group of the calls before it, which counts it", async () => {
    const live = await run([
      starts("c1", "book_room"),
      writes("c1", "{}"),
      ends("c1"),
      starts("c2", "book_room"),
    ]);

    expect(all(live, ".tool-group")).toHaveLength(1);
    expect(text(live, ".tool-group-label")).toBe("Working through 2 steps");
    expect(all(live, ".tool-call-repeat").map((ordinal) => ordinal.textContent)).toEqual(["(2)"]);
  });

  it("shows which connector the call is from at once", async () => {
    const connector = { id: "linear", name: "Linear", host: "mcp.linear.app" };
    const live = await run([starts("c1", "create_issue", { metadata: { connector } })]);

    expect(card(live).textContent).toContain("Linear");
  });

  it("ends the reasoning before it, whose own end never came", async () => {
    const live = await run([
      { type: "REASONING_START", messageId: "think" },
      { type: "REASONING_MESSAGE_START", messageId: "think", role: "reasoning" },
      { type: "REASONING_MESSAGE_CONTENT", messageId: "think", delta: "A room, then." },
      starts("c1", "book_room"),
    ]);

    expect(all(live, ".thoughts")).toHaveLength(1);
    expect(all(live, ".thoughts[data-streaming]")).toHaveLength(0);
  });

  it("gets the line for a run that goes quiet while the call is written", async () => {
    const live = await run([starts("c1", "book_room")]);
    expect(all(live, ".pending")).toHaveLength(0);
    await wait(30_100);

    expect(text(live, ".pending-quiet")).toBe("Still working");
  });

  it("does not run a page's tool before its arguments are there", async () => {
    const handler = vi.fn(() => "ok");
    const asked: string[] = [];
    const live = await run([starts("c1", "wave"), writes("c1", '{"hand":')], {}, (el) => {
      el.registerTool({ name: "wave", description: "Wave", parameters: {}, handler });
      el.formatToolPayload = ({ kind }) => {
        asked.push(kind);
        return null;
      };
    });
    expect(handler).not.toHaveBeenCalled();
    await live.stream([writes("c1", '"left"}'), ends("c1"), FINISHED]);
    await live.end();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(asked).toEqual(["arguments", "result"]);
    expect(card(live).getAttribute("data-status")).toBe("done");
  });
});

describe("a form's call, while it is written", () => {
  it("says that a form is being prepared, and then has its own name", async () => {
    const live = await run([starts("c1", "render_a2ui")]);
    expect(text(live, ".tool-group-label")).toBe("Preparing a form");
    expect(text(live, ".tool-group-meta")).toBe("");
    await live.stream([writes("c1", "{}"), ends("c1")]);

    expect(text(live, ".tool-group-label")).toBe("Render a2ui");
    expect(text(live, ".tool-call-name")).toBe("Render a2ui");
  });

  it("keeps the name the host gives the tool, and the host's own words", async () => {
    const named = await run([starts("c1", "render_a2ui")], {}, (el) => {
      el.toolSummaries = { render_a2ui: "Show a page" };
      el.strings = { toolPreparing: "being written" };
    });
    expect(text(named, ".tool-group-label")).toBe("Show a page");
    expect(text(named, ".tool-group-meta")).toBe("being written");

    const worded = await run([starts("c1", "render_a2ui")], {}, (el) => {
      el.strings = { toolPreparingForm: "Laying it out" };
    });
    expect(text(worded, ".tool-group-label")).toBe("Laying it out");
  });

  it("takes a name from a catalog that arrives while it is written", async () => {
    let answer: (response: Response) => void = () => {};
    const live = await liveRun(
      (fetch) =>
        vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
          String(input) === "/tools/"
            ? new Promise<Response>((resolve) => {
                answer = resolve;
              })
            : fetch(input, init),
        ),
      () => wait(5),
      [STARTED, starts("c1", "render_a2ui")],
      () => new Response("{}"),
      { "data-tools-url": "/tools/" },
    );
    expect(text(live, ".tool-group-label")).toBe("Preparing a form");
    answer(
      new Response(JSON.stringify([{ name: "render_a2ui", summary: "Draw a page" }]), {
        headers: { "Content-Type": "application/json" },
      }),
    );
    await wait(5);

    expect(text(live, ".tool-group-label")).toBe("Draw a page");
    expect(text(live, ".tool-group-meta")).toBe("preparing...");
  });
});

describe("a call that draws no card at its start", () => {
  it("is a skill's load, which is a notice once its arguments are there", async () => {
    const live = await run([starts("s1", "load_capability"), writes("s1", '{"id":')]);
    expect(all(live, ".tool-call, .run-notice")).toHaveLength(0);
    await live.stream([writes("s1", '"refunds"}'), ends("s1")]);

    expect(all(live, ".tool-call")).toHaveLength(0);
    expect(all(live, ".run-notice")).toHaveLength(1);
  });

  it("is a sub-agent's", async () => {
    const live = await run([
      starts("c1", "delegate"),
      writes("c1", "{}"),
      ends("c1"),
      { type: "SUBAGENT_STARTED", subagentRunId: "child", name: "researcher" },
      starts("c2", "search", { subagentRunId: "child" }),
    ]);

    expect(card(live).getAttribute("data-tool-name")).toBe("delegate");
  });
});

describe("a run that ends before the call is written", () => {
  it.each([
    ["is stopped", async (live: LiveRun) => all(live, ".send")[0]?.click()],
    [
      "fails",
      async (live: LiveRun) => {
        await live.stream([{ type: "RUN_ERROR", message: "No." }]);
        await live.end();
      },
    ],
    ["loses its connection", (live: LiveRun) => live.end()],
    ["says that it finished", (live: LiveRun) => live.stream([FINISHED])],
  ])("settles the card as not finished when it %s", async (_how, over) => {
    const finished: RunFinishedDetail[] = [];
    const missed = vi.fn();
    const live = await run([starts("c1", "render_a2ui"), writes("c1", '{"a')], {}, (el) => {
      el.addEventListener(RUN_FINISHED_EVENT, (event) => {
        finished.push((event as CustomEvent<RunFinishedDetail>).detail);
      });
      el.addEventListener(MISSED_CALLS_EVENT, missed);
    });
    expect(card(live).hasAttribute("data-preparing")).toBe(true);
    await over(live);
    await wait(5);

    expect(card(live).getAttribute("data-status")).toBe("interrupted");
    expect(card(live).hasAttribute("data-preparing")).toBe(false);
    expect(text(live, ".tool-call-status")).toBe("◌ not finished");
    expect(text(live, ".tool-group-label")).toBe("Render a2ui");
    expect(text(live, ".tool-group-meta")).toBe("1 not finished");
    expect(all(live, '[data-state="running"], .pending')).toHaveLength(0);
    expect(finished.map(({ tools }) => tools)).toEqual([[]]);
    expect(missed).not.toHaveBeenCalled();
  });
});

describe("a card a run's end left unwritten, once its id comes again", () => {
  const result = (id: string, content: string): unknown => ({
    type: "TOOL_CALL_RESULT",
    toolCallId: id,
    messageId: `result-${id}-${content}`,
    content,
  });

  /** A run with one call done and a second cut off while written, then another run. */
  async function cutOff(mode: string): Promise<LiveRun> {
    const live = await run(
      [
        starts("c0", "book_room"),
        writes("c0", "{}"),
        ends("c0"),
        result("c0", "Booked"),
        starts("c1", "book_room"),
        writes("c1", '{"room":'),
      ],
      { "data-tool-display": mode },
    );
    await live.end();
    void live.el.sendMessage("Again.");
    await live.settle();
    await live.stream([STARTED]);
    return live;
  }

  const cards = (live: LiveRun): HTMLElement[] => all(live, ".tool-call");
  const groups = (live: LiveRun): (string | null)[][] =>
    all(live, ".tool-group").map((group) => [
      group.getAttribute("data-state"),
      group.getAttribute("data-count"),
    ]);

  it.each(["full", "grouped"])("is drawn anew where it was (%s)", async (mode) => {
    const grouped = mode === "grouped";
    const live = await cutOff(mode);
    const again = all(live, ".message--user")[1] as HTMLElement;

    await live.stream([starts("c1", "cancel_room")]);

    expect(cards(live)).toHaveLength(2);
    const card = cards(live)[1] as HTMLElement;
    expect(card.getAttribute("data-status")).toBe("pending");
    expect(card.getAttribute("data-preparing")).toBe("");
    expect(card.querySelector(".tool-call-name")?.textContent).toBe("Cancel room");
    expect(card.querySelector(".tool-call-section:not([hidden])")).toBeNull();
    expect(card.compareDocumentPosition(again)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(groups(live)).toEqual(grouped ? [["running", "2"]] : []);
    expect(all(live, ".tool-group-note").map((note) => note.textContent)).toEqual(
      grouped ? ["Cancel room"] : [],
    );
    expect(all(live, ".tool-call-repeat")).toHaveLength(0);

    await live.stream([writes("c1", '{"room":"Red"}'), ends("c1"), result("c1", "Cancelled")]);

    expect(cards(live)[1]).toBe(card);
    expect(card.getAttribute("data-status")).toBe("done");
    expect(card.querySelector(".tool-call-section--args")?.textContent).toContain("Red");
    expect(card.querySelector(".tool-call-section--result")?.textContent).toContain("Cancelled");
    expect(groups(live)).toEqual(grouped ? [["done", "2"]] : []);
    expect(all(live, ".tool-group-note")).toHaveLength(0);
  });

  it.each(["full", "grouped"])(
    "is drawn anew by a call that arrives complete, with no start (%s)",
    async (mode) => {
      let runs = 0;
      const script = (emit: Emit): void => {
        runs += 1;
        if (runs === 1) {
          emit.toolStart("c1", "book_room");
          return;
        }
        emit.toolCall("c1", "book_room", { room: "Blue" });
        emit.toolResult("c1", "Booked");
      };
      const el = document.createElement(ELEMENT_TAG) as AgUiChat;
      el.setAttribute("endpoint", "/agent/");
      el.setAttribute("data-tool-display", mode);
      el.agentFactory = () => makeFakeAgent({ script }).agent;
      document.body.appendChild(el);
      const found = (selector: string): HTMLElement[] => [
        ...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector),
      ];
      await el.sendMessage("Book it.");
      expect(found(".tool-call")[0]?.getAttribute("data-status")).toBe("interrupted");

      await el.sendMessage("Again.");

      expect(found(".tool-call")).toHaveLength(1);
      const card = found(".tool-call")[0] as HTMLElement;
      expect(card.getAttribute("data-status")).toBe("done");
      expect(card.querySelector(".tool-call-section--args")?.textContent).toContain("Blue");
      const again = found(".message--user")[1] as HTMLElement;
      expect(card.compareDocumentPosition(again)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    },
  );

  it("is not one still being written, which a start sent again leaves alone", async () => {
    const seen: Element[] = [];
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    const found = (): Element[] => [
      ...(el.shadowRoot as ShadowRoot).querySelectorAll(".tool-call"),
    ];
    const script = (emit: Emit): void => {
      emit.toolStart("c1", "book_room");
      seen.push(...found());
      emit.toolStart("c1", "book_room");
      seen.push(...found());
    };
    el.agentFactory = () => makeFakeAgent({ script }).agent;
    document.body.appendChild(el);

    await el.sendMessage("Book it.");

    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(seen[0]);
  });
});
