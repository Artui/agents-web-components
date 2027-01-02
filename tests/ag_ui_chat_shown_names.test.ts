/**
 * What a chat calls a named agent on the link of the card that started it and on the card of
 * what it sent back. The runs are `scripts/record_delegate_to_fixture.py`'s: two agents,
 * `weekly-report-7f3a` and `weekly-report-b21c`, are both named "Weekly report".
 */

import type { Message } from "@ag-ui/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, OPEN_THREAD_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { OpenThreadDetail } from "../src/core/events/open_thread_detail.js";
import fixture from "./fixtures/delegate_to.json";

defineChat();

const NAMED = fixture.named.stored as unknown as readonly Message[];
const SAME_NAME = fixture.sameName as unknown as readonly Message[];
const UNNAMED = fixture.stored as unknown as readonly Message[];
const LINKS = ".child-session-link";
const TITLES = ".child-report-title";

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function store(messages: readonly Message[]): ClientConversationStore {
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(messages),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

async function reloaded(
  messages: readonly Message[],
  before?: (el: AgUiChat) => void,
): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.conversationStore = store(messages);
  before?.(el);
  document.body.appendChild(el);
  await settle();
  return el;
}

function text(el: AgUiChat, selector: string): (string | null)[] {
  return [...(el.shadowRoot?.querySelectorAll(selector) ?? [])].map((node) => node.textContent);
}

/** `messages` with `change` made to each `delegate_to` receipt and each report's task. */
function changed(
  messages: readonly Message[],
  change: {
    receipt?: (receipt: Record<string, unknown>) => void;
    task?: (task: Record<string, unknown>) => void;
  },
): readonly Message[] {
  const copy = structuredClone(messages) as unknown as Record<string, unknown>[];
  for (const message of copy) {
    const content = message["content"];
    if (message["role"] === "tool" && String(content).startsWith("{")) {
      const receipt = JSON.parse(String(content)) as Record<string, unknown>;
      change.receipt?.(receipt);
      message["content"] = JSON.stringify(receipt);
    }
    if (message["role"] === "activity") {
      const delivered = (content as { messages: { metadata: { task: object } }[] }).messages;
      for (const one of delivered) {
        change.task?.(one.metadata.task as Record<string, unknown>);
      }
    }
  }
  return copy as unknown as readonly Message[];
}

/** The parts of a recorded conversation that are its reports, with no call that linked them. */
function reportsOnly(messages: readonly Message[]): readonly Message[] {
  return messages.filter((message) => message.role === "activity");
}

describe("an agent with a name", () => {
  it("is named on the link and on its report after a reload", async () => {
    const el = await reloaded(NAMED);
    expect(text(el, LINKS)).toEqual(["Open the Weekly report task"]);
    expect(text(el, TITLES)).toEqual(["Report from Weekly report"]);
    expect(text(el, ".child-report-link")).toEqual(["Open the Weekly report task"]);
  });

  it("is named as the receipt and the report stream in", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-tool-display", "full");
    const events = fixture.named.sse.split(/(?<=\n\n)/);
    const fetch = vi.fn(() => Promise.resolve(new Response(events.join(""))));
    vi.stubGlobal("fetch", fetch);
    document.body.appendChild(el);
    await el.sendMessage("@weekly-report-7f3a check the March invoices");
    await settle();
    expect(text(el, LINKS)).toEqual(["Open the Weekly report task"]);
    expect(text(el, TITLES)).toEqual(["Report from Weekly report"]);
  });

  it("is named on its report where no link is on screen", async () => {
    const el = await reloaded(reportsOnly(NAMED));
    expect(text(el, LINKS)).toEqual([]);
    expect(text(el, TITLES)).toEqual(["Report from Weekly report"]);
  });

  it("is not put through formatAgentName, which is given a configuration's id", async () => {
    const format = vi.fn(() => "Assistant");
    const el = await reloaded(NAMED, (chat) => {
      chat.formatAgentName = format;
    });
    expect(text(el, LINKS)).toEqual(["Open the Weekly report task"]);
    expect(format).not.toHaveBeenCalled();
  });

  it("keeps the id in the attribute and in what a click opens", async () => {
    const el = await reloaded(NAMED);
    const opened: OpenThreadDetail[] = [];
    el.addEventListener(OPEN_THREAD_EVENT, (event) => {
      event.preventDefault();
      opened.push((event as CustomEvent<OpenThreadDetail>).detail);
    });
    for (const selector of [LINKS, ".child-report-link"]) {
      const link = el.shadowRoot?.querySelector<HTMLButtonElement>(selector);
      expect(link?.getAttribute("data-agent-id")).toBe("assistant");
      link?.click();
    }
    expect(opened).toEqual([
      { agentId: "assistant", threadId: "child-1" },
      { agentId: "assistant", threadId: "child-1" },
    ]);
  });

  it("lends its name to a report that carries none, from the link of its thread", async () => {
    const el = await reloaded(
      changed(NAMED, {
        task: (task) => {
          delete task["agentHandle"];
          delete task["shownName"];
        },
      }),
    );
    expect(text(el, TITLES)).toEqual(["Report from Weekly report"]);
  });

  it.each([
    ["a name", { shownName: "Monthly report" }, "Monthly report"],
    ["a handle alone", { shownName: undefined }, "weekly-report-7f3a"],
    ["a name and no handle", { agentHandle: undefined, shownName: "Monthly" }, "Monthly"],
  ])("keeps a report's own word over its link's, for %s", async (_which, task, called) => {
    const el = await reloaded(changed(NAMED, { task: (held) => Object.assign(held, task) }));
    expect(text(el, LINKS)).toEqual(["Open the Weekly report task"]);
    expect(text(el, TITLES)).toEqual([`Report from ${called}`]);
  });

  it("is named on a report that carries a name and no handle", async () => {
    const el = await reloaded(
      changed(NAMED, {
        task: (task) => {
          delete task["agentHandle"];
        },
      }),
    );
    expect(text(el, TITLES)).toEqual(["Report from Weekly report"]);
  });

  it.each(["", 7, null, "  ", { name: "x" }])(
    "reads no name off %j, and shows the handle",
    async (value) => {
      const el = await reloaded(
        changed(NAMED, {
          receipt: (receipt) => {
            receipt["shown_name"] = value;
          },
          task: (task) => {
            task["shownName"] = value;
          },
        }),
      );
      expect(text(el, LINKS)).toEqual(["Open the weekly-report-7f3a task"]);
      expect(text(el, TITLES)).toEqual(["Report from weekly-report-7f3a"]);
    },
  );

  it("sets a name as text, on one line", async () => {
    const name = "<img src=x onerror=alert(1)>\n  Reports";
    const el = await reloaded(
      changed(NAMED, {
        receipt: (receipt) => {
          receipt["shown_name"] = name;
        },
        task: (task) => {
          task["shownName"] = name;
        },
      }),
    );
    expect(text(el, LINKS)).toEqual(["Open the <img src=x onerror=alert(1)> Reports task"]);
    expect(text(el, TITLES)).toEqual(["Report from <img src=x onerror=alert(1)> Reports"]);
    expect(text(el, ".child-report-title img, .child-session-link img")).toEqual([]);
  });
});

describe("two agents that would read the same", () => {
  const one = "Weekly report (weekly-report-7f3a)";
  const other = "Weekly report (weekly-report-b21c)";

  it("show their handles beside one name, on every link and report", async () => {
    const el = await reloaded(SAME_NAME);
    expect(text(el, LINKS)).toEqual([`Open the ${one} task`, `Open the ${other} task`]);
    expect(text(el, TITLES)).toEqual([`Report from ${one}`, `Report from ${other}`]);
    expect(text(el, ".child-report-link")).toEqual([
      `Open the ${one} task`,
      `Open the ${other} task`,
    ]);
  });

  it("do so on reports that came back together with no link on screen", async () => {
    const delivered = reportsOnly(SAME_NAME) as unknown as {
      content: { messages: unknown[] };
    }[];
    const messages = delivered.flatMap((activity) => activity.content.messages);
    const together = { ...delivered[0], content: { messages } };
    const el = await reloaded([together as unknown as Message]);
    expect(text(el, TITLES)).toEqual([`Report from ${one}`, `Report from ${other}`]);
  });

  it("rewords what was drawn before the second was", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-tool-display", "full");
    const second = fixture.named.sse
      .replaceAll("7f3a", "b21c")
      .replaceAll("child-1", "child-2")
      .replaceAll('"c1"', '"c3"')
      .replaceAll('"c2"', '"c4"')
      .replaceAll(/"m(\d+)"/g, '"n$1"');
    const streams = [fixture.named.sse, second];
    let turn = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(streams[turn++]))),
    );
    document.body.appendChild(el);
    await el.sendMessage("one");
    await settle();
    expect(text(el, LINKS)).toEqual(["Open the Weekly report task"]);
    await el.sendMessage("two");
    await settle();
    expect(text(el, LINKS)).toEqual([`Open the ${one} task`, `Open the ${other} task`]);
    expect(text(el, TITLES)).toEqual([`Report from ${one}`, `Report from ${other}`]);
  });

  it("include one whose bare handle is the other's name", async () => {
    const el = await reloaded(
      changed(SAME_NAME, {
        receipt: (receipt) => {
          if (receipt["handle"] === "weekly-report-b21c") {
            receipt["handle"] = "Weekly report";
            delete receipt["shown_name"];
          }
        },
        task: (task) => {
          if (task["agentHandle"] === "weekly-report-b21c") {
            delete task["agentHandle"];
            delete task["shownName"];
          }
        },
      }),
    );
    expect(text(el, LINKS)).toEqual([`Open the ${one} task`, "Open the Weekly report task"]);
    expect(text(el, TITLES)).toEqual([`Report from ${one}`, "Report from Weekly report"]);
  });

  it("are not one agent delegated to twice", async () => {
    const el = await reloaded(
      changed(SAME_NAME, {
        receipt: (receipt) => {
          receipt["handle"] = "weekly-report-7f3a";
        },
        task: (task) => {
          task["agentHandle"] = "weekly-report-7f3a";
        },
      }),
    );
    expect(text(el, LINKS)).toEqual(Array(2).fill("Open the Weekly report task"));
    expect(text(el, TITLES)).toEqual(Array(2).fill("Report from Weekly report"));
  });
});

describe("an agent with no name beyond its handle", () => {
  it("draws as it did: the handle on the link and the report", async () => {
    const el = await reloaded(UNNAMED);
    expect(text(el, LINKS)).toEqual(["Open the researcher task"]);
    expect(text(el, TITLES)).toEqual(["Report from researcher"]);
  });

  it("is named by a report's own handle where no link is on screen", async () => {
    const el = await reloaded(
      changed(reportsOnly(NAMED), {
        task: (task) => {
          delete task["shownName"];
        },
      }),
    );
    expect(text(el, TITLES)).toEqual(["Report from weekly-report-7f3a"]);
  });

  it("is the configuration where an old report has neither a link nor keys", async () => {
    const el = await reloaded(reportsOnly(UNNAMED), (chat) => {
      chat.formatAgentName = () => "Assistant";
    });
    expect(text(el, TITLES)).toEqual(["Report from Assistant"]);
  });

  it("leaves a report's text alone when rewording changes nothing", async () => {
    const el = await reloaded(NAMED);
    const lines = (): (Node | null | undefined)[] =>
      [TITLES, LINKS].map((selector) => el.shadowRoot?.querySelector(selector)?.firstChild);
    const held = lines();
    el.formatAgentName = () => "Assistant";
    expect(lines()[0]).toBe(held[0]);
    expect(lines()[1]).toBe(held[1]);
  });
});
