import type { Message } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { ActionMessage } from "../src/core/action_message.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type {
  ClientConversationStore,
  NavigationCheckpoint,
  ThreadMeta,
} from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { MessageActionDetail } from "../src/core/events/message_action_detail.js";
import type { MessageAction } from "../src/core/message_action.js";
import fixture from "./fixtures/model_fallback.json";

const unparsed = vi.hoisted(() => ({ icon: false }));

// DOMPurify answers null for input it cannot parse, only when a test asks for that.
vi.mock("dompurify", async (importOriginal) => {
  const { default: original } = await importOriginal<typeof import("dompurify")>();
  const create = (...args: Parameters<typeof original>) => {
    const purifier = original(...args);
    if (unparsed.icon) {
      purifier.sanitize = (() => null) as unknown as typeof purifier.sanitize;
    }
    return purifier;
  };
  return { default: Object.assign(create, original) };
});

defineChat();

const USER: Message = { id: "u1", role: "user", content: "hi" };
const STORED = [USER, ...(fixture.runs.fallback.stored as unknown as Message[])];
const FAILED = [
  { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
  { type: "RUN_ERROR", message: "the model is down" },
]
  .map((event) => `data: ${JSON.stringify(event)}\n\n`)
  .join("");

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function store(seed: readonly Message[]): ClientConversationStore {
  let saved = JSON.parse(JSON.stringify(seed)) as Message[];
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: (): Promise<readonly Message[] | null> =>
      Promise.resolve(saved.length === 0 ? null : saved),
    saveMessages: (_threadId: string, messages: readonly Message[]): void => {
      saved = [...messages];
    },
    loadCheckpoint: (): NavigationCheckpoint | null => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: (): Promise<readonly ThreadMeta[]> => Promise.resolve([]),
    renameThread: () => {},
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

type Setup = (el: AgUiChat) => void;

function mount(seed: readonly Message[], setup: Setup): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.conversationStore = store(seed);
  setup(el);
  document.body.appendChild(el);
  return el;
}

async function live(setup: Setup, sse = fixture.runs.fallback.sse): Promise<AgUiChat> {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
      ),
    ),
  );
  const el = mount([], setup);
  await settle();
  await el.sendMessage("hi");
  await settle();
  return el;
}

async function restored(setup: Setup): Promise<AgUiChat> {
  const el = mount(STORED, setup);
  await settle();
  return el;
}

const TICKET: MessageAction = { id: "ticket", label: "Create a ticket" };

function hosted(actions: readonly MessageAction[], seen: ActionMessage[] = []): Setup {
  return (el) => {
    el.messageActions = (message) => {
      seen.push(message);
      return actions;
    };
  };
}

function row(el: AgUiChat): HTMLElement {
  return shadow(el).querySelector(".message--assistant + .message-actions") as HTMLElement;
}

function hostButtons(el: AgUiChat): HTMLButtonElement[] {
  return Array.from(shadow(el).querySelectorAll<HTMLButtonElement>(".message-action--host"));
}

function pressed(el: AgUiChat): MessageActionDetail[] {
  const details: MessageActionDetail[] = [];
  el.addEventListener("ag-ui-message-action", (event) => {
    details.push((event as CustomEvent<MessageActionDetail>).detail);
  });
  return details;
}

describe("a host's own buttons in an answer's action row", () => {
  it("draws a host action in a live answer's row and fires its event on click", async () => {
    const seen: ActionMessage[] = [];
    const el = await live(hosted([TICKET], seen));
    expect(seen).toEqual([{ id: "m0", content: "from the spare" }]);
    const [button] = hostButtons(el);
    expect(button?.parentElement).toBe(row(el));
    expect(button?.getAttribute("part")).toBe("message-action message-action-ticket");
    expect(button?.textContent).toBe("Create a ticket");
    expect(button?.getAttribute("aria-label")).toBe("Create a ticket");

    const outer: Event[] = [];
    document.body.addEventListener("ag-ui-message-action", (event) => outer.push(event));
    const details = pressed(el);
    button?.click();
    expect(details).toEqual([
      { id: "ticket", messageId: "m0", threadId: "t1", content: "from the spare" },
    ]);
    expect(outer).toHaveLength(1);
  });

  it("draws the same host action under the restored answer", async () => {
    const seen: ActionMessage[] = [];
    const el = await restored(hosted([TICKET], seen));
    expect(seen).toEqual([{ id: "m0", content: "from the spare" }]);
    expect(hostButtons(el).map((button) => button.textContent)).toEqual(["Create a ticket"]);
    const details = pressed(el);
    hostButtons(el)[0]?.click();
    expect(details[0]?.messageId).toBe("m0");
  });

  it("gives user messages no host actions", async () => {
    const el = await restored(hosted([TICKET]));
    const user = shadow(el).querySelector(".message--user") as HTMLElement;
    expect(user.nextElementSibling?.classList.contains("message-actions") ?? false).toBe(false);
    expect(hostButtons(el)).toHaveLength(1);
    expect(hostButtons(el)[0]?.closest(".message-actions")).toBe(row(el));
  });

  it("asks nothing for a failed run, which is not an answer", async () => {
    const seen: ActionMessage[] = [];
    const el = await live(hosted([TICKET], seen), FAILED);
    expect(seen).toEqual([]);
    expect(hostButtons(el)).toEqual([]);
  });

  it("puts host actions after copy, with Retry still first", async () => {
    const el = await live(hosted([TICKET, { id: "insert_2", label: "Insert" }]));
    const parts = Array.from(row(el).children, (child) => child.getAttribute("part"));
    expect(parts).toEqual([
      "message-action message-action-retry",
      "message-action message-action-copy",
      "message-action message-action-ticket",
      "message-action message-action-insert_2",
    ]);
  });

  it("builds the row for host actions alone when the built-in ones are off", async () => {
    const el = await restored((host) => {
      host.setAttribute("data-message-actions", "false");
      hosted([TICKET])(host);
    });
    expect(Array.from(row(el).children, (child) => child.textContent)).toEqual(["Create a ticket"]);
  });

  it("draws no host action without a hook, or for an empty list", async () => {
    const el = await restored(() => {});
    expect(hostButtons(el)).toEqual([]);
    document.body.innerHTML = "";
    const off = await restored((host) => {
      host.setAttribute("data-message-actions", "false");
      hosted([])(host);
    });
    expect(shadow(off).querySelector(".message-actions")).toBeNull();
  });

  it("survives a hook that throws or returns no list, logging it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await restored((host) => {
      host.messageActions = () => {
        throw new Error("boom");
      };
    });
    expect(hostButtons(el)).toEqual([]);
    expect(row(el).querySelector(".message-action--copy")).not.toBeNull();
    expect(warn).toHaveBeenCalledWith("<ag-ui-chat>: messageActions failed", expect.any(Error));
    document.body.innerHTML = "";
    const odd = await restored((host) => {
      host.messageActions = () => "ticket" as unknown as readonly MessageAction[];
    });
    expect(hostButtons(odd)).toEqual([]);
  });

  it("drops an action with a bad id, a reserved id, a repeated id or no label", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await restored(
      hosted([
        TICKET,
        { id: "has space", label: "Spaced" },
        { id: "retry", label: "Mine" },
        { id: "copy", label: "Mine" },
        { id: "icon", label: "Holder" },
        { id: "label-copy", label: "Holder" },
        { id: "", label: "Empty" },
        { id: "ticket", label: "Again" },
        { id: "blank", label: "  " },
        { id: 7, label: "Number" } as unknown as MessageAction,
        null as unknown as MessageAction,
      ]),
    );
    expect(hostButtons(el).map((button) => button.textContent)).toEqual(["Create a ticket"]);
    expect(warn).toHaveBeenCalledTimes(10);
  });

  it("drops an action whose label or icon is not a string, keeping the others", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await restored(
      hosted([
        { id: "numbered", label: 7 } as unknown as MessageAction,
        { id: "pictured", label: "Pictured", icon: 5 } as unknown as MessageAction,
        TICKET,
      ]),
    );
    expect(hostButtons(el).map((button) => button.textContent)).toEqual(["Create a ticket"]);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("draws nothing for a hook that returns nothing, a lone action or a Set instead of a list", async () => {
    const el = await restored((host) => {
      host.messageActions = () => undefined as unknown as readonly MessageAction[];
    });
    expect(hostButtons(el)).toEqual([]);
    document.body.innerHTML = "";
    const lone = await restored((host) => {
      host.messageActions = () => TICKET as unknown as readonly MessageAction[];
    });
    expect(hostButtons(lone)).toEqual([]);
    expect(row(lone).querySelector(".message-action--copy")).not.toBeNull();
    document.body.innerHTML = "";
    const set = await restored((host) => {
      host.messageActions = () => new Set([TICKET]) as unknown as readonly MessageAction[];
    });
    expect(hostButtons(set)).toEqual([]);
  });

  it("reads the hook per answer, so a hook set late applies from the next one", async () => {
    const el = await restored(() => {});
    expect(hostButtons(el)).toEqual([]);
    el.messageActions = () => [TICKET];
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(fixture.runs.fallback.sse, {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          }),
        ),
      ),
    );
    await el.sendMessage("again");
    await settle();
    expect(hostButtons(el)).toHaveLength(1);
  });

  it("draws the label when the icon leaves no svg behind", async () => {
    const el = await restored(hosted([{ ...TICKET, icon: "<b>not an svg</b>" }]));
    const [button] = hostButtons(el);
    expect(button?.querySelector(".message-action-label")?.textContent).toBe("Create a ticket");
    expect(button?.querySelector(".message-action-icon")).toBeNull();
  });

  it("draws the label when DOMPurify cannot parse the icon", async () => {
    unparsed.icon = true;
    try {
      const el = await restored(hosted([{ ...TICKET, icon: "<svg></svg>" }]));
      const [button] = hostButtons(el);
      expect(button?.querySelector(".message-action-label")?.textContent).toBe("Create a ticket");
      expect(button?.querySelector(".message-action-icon")).toBeNull();
    } finally {
      unparsed.icon = false;
    }
  });
});

describe("the composer's length counter", () => {
  it("is exposed as a part", async () => {
    const el = await restored(() => {});
    expect(shadow(el).querySelector(".composer-counter")?.getAttribute("part")).toBe(
      "composer-counter",
    );
  });
});
