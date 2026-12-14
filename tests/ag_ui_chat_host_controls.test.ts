import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";
import { shownThread } from "./helpers/shown_thread.js";

defineChat();

function shadow(el: AgUiChat): ShadowRoot {
  const root = el.shadowRoot;
  if (root === null) {
    throw new Error("expected a shadow root");
  }
  return root;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
}

/** A chat whose run starts and then waits until `open` is called. */
function mountHeld(): {
  el: AgUiChat;
  open: () => void;
  order: string[];
  handle: ReturnType<typeof makeFakeAgent>;
} {
  let open: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    open = resolve;
  });
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  const handle = makeFakeAgent({
    script: async (emit) => {
      emit.runStart();
      await held;
    },
  });
  el.agentFactory = () => handle.agent;
  const order: string[] = [];
  el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    order.push(`finished:${(event as CustomEvent<RunFinishedDetail>).detail.outcome}`);
  });
  document.body.append(el);
  return { el, open, order, handle };
}

function mount(attributes: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  document.body.append(el);
  return el;
}

function emptySlotText(el: AgUiChat): string {
  return shadow(el).querySelector('slot[name="empty"]')?.textContent ?? "";
}

function input(el: AgUiChat): HTMLTextAreaElement {
  const box = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
  if (box === null) {
    throw new Error("expected a composer");
  }
  return box;
}

describe("stop()", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ends a running run, reported stopped, and resolves after run-finished", async () => {
    const { el, open, order } = mountHeld();
    void el.sendMessage("book it");
    await flush();
    expect(el.running).toBe(true);

    const stopped = el.stop().then(() => {
      order.push("resolved");
    });
    open();
    await stopped;

    expect(el.running).toBe(false);
    expect(order).toEqual(["finished:stopped", "resolved"]);
  });

  it("stays pending until the run has settled", async () => {
    const { el, open } = mountHeld();
    void el.sendMessage("book it");
    await flush();
    let resolved = false;
    void el.stop().then(() => {
      resolved = true;
    });
    await flush();
    // Held open: the cancel cannot settle what the agent has not let go of.
    expect(resolved).toBe(false);
    open();
    await flush();
    expect(resolved).toBe(true);
  });

  it("resolves at once when idle, and dispatches nothing", async () => {
    const el = mount();
    const seen = vi.fn();
    el.addEventListener(RUN_FINISHED_EVENT, seen);

    await expect(el.stop()).resolves.toBeUndefined();
    expect(seen).not.toHaveBeenCalled();
  });

  it("ends a checkpoint continuation not yet streaming, as the Stop button would", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          runs: [
            {
              run_id: "r1",
              get thread_id() {
                return shownThread();
              },
              parent_run_id: null,
              started_at: "2026-07-27T12:00:00+00:00",
              continuable: true,
            },
          ],
        }),
      })),
    );
    let open: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      open = resolve;
    });
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-runs-url", "/agent/runs/");
    const handle = makeFakeAgent({
      script: async (emit) => {
        await held;
        emit.runStart();
      },
    });
    el.agentFactory = () => handle.agent;
    document.body.append(el);
    (shadow(el).querySelector(".header-btn--checkpoints") as HTMLButtonElement).click();
    await flush();
    input(el).value = "go on";
    (shadow(el).querySelector(".checkpoint-resume") as HTMLButtonElement).click();
    await flush();
    // The continuation is held, and the composer's own flag is not yet on.
    expect(el.running).toBe(false);

    await expect(el.stop()).resolves.toBeUndefined();
    open();
    await flush();

    expect(handle.abortRuns).toBe(1);
  });

  it("stops a send held behind the connect-time restore, and runs nothing", async () => {
    const { el, open, handle } = mountHeld();
    void el.sendMessage("go");
    await el.stop();
    await flush();
    open();
    await flush();

    expect(el.running).toBe(false);
    expect(handle.runParams).toHaveLength(0);
  });

  it("leaves the restore of a just-connected element holding, so a send still waits on it", async () => {
    let load: (messages: null) => void = () => {};
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    const handle = makeFakeAgent({ script: async (emit) => emit.runStart() });
    el.agentFactory = () => handle.agent;
    el.conversationStore = {
      threadId: () => "t1",
      setActiveThread: () => {},
      loadMessages: () =>
        new Promise<null>((resolve) => {
          load = resolve;
        }),
      saveMessages: () => {},
      loadCheckpoint: () => null,
      saveCheckpoint: () => {},
      clear: () => {},
      listThreads: () => Promise.resolve([]),
      renameThread: () => {},
    };
    document.body.append(el);
    await expect(el.stop()).resolves.toBeUndefined();
    void el.sendMessage("after");
    await flush();
    expect(handle.runParams).toHaveLength(0);

    load(null);
    await flush();
    expect(handle.runParams).toHaveLength(1);
  });

  it("leaves Retry offered when idle, since nothing was stopped", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    const handle = makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        throw new Error("the model is down");
      },
    });
    el.agentFactory = () => handle.agent;
    document.body.append(el);
    await flush();
    await el.run({ forwardedProps: { action: "approve" }, message: { id: "t1", content: "Go" } });
    await flush();
    const retry = (): number => shadow(el).querySelectorAll(".message-action--retry").length;
    expect(retry()).toBe(1);

    await el.stop();
    expect(retry()).toBe(1);
  });

  it("is what Escape in the composer calls", async () => {
    const { el } = mountHeld();
    const stop = vi.spyOn(el, "stop");
    void el.sendMessage("book it");
    await flush();
    input(el).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("is what the Stop button calls", async () => {
    const { el } = mountHeld();
    const stop = vi.spyOn(el, "stop");
    void el.sendMessage("book it");
    await flush();
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe("renameThread()", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  it("retitles the header, the open tab and the store", () => {
    const el = mount({ "title-text": "auto" });
    const threadId = el.conversationStore.threadId();
    el.conversationStore.saveMessages(threadId, [
      { id: "u1", role: "user", content: "first words" },
    ] as never);
    el.openTab(threadId);
    const store = vi.spyOn(el.conversationStore, "renameThread");

    el.renameThread(threadId, "Quarterly report");

    expect(el.threadTitle).toBe("Quarterly report");
    expect(el.tabs.find((tab) => tab.threadId === threadId)?.title).toBe("Quarterly report");
    expect(store).toHaveBeenCalledWith(threadId, "Quarterly report");
  });

  it("is what the drawer's rename calls", async () => {
    const el = mount({ "data-threads": "" });
    el.conversationStore.saveMessages("t1", [
      { id: "u1", role: "user", content: "alpha" },
    ] as never);
    const rename = vi.spyOn(el, "renameThread");
    shadow(el).querySelector<HTMLButtonElement>(".header-btn--history")?.click();
    await flush();
    shadow(el).querySelector<HTMLButtonElement>(".drawer-row-rename")?.click();
    const field = shadow(el).querySelector<HTMLInputElement>(".drawer-rename-input");
    if (field === null) {
      throw new Error("expected a rename input");
    }
    field.value = "Renamed";
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));

    expect(rename).toHaveBeenCalledWith("t1", "Renamed");
  });
});

describe("draft", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("reads and replaces the composer's text, and appends with +=", () => {
    const el = mount();
    input(el).value = "typed";
    expect(el.draft).toBe("typed");

    el.draft = "Summarise";
    el.draft += " this page";

    expect(input(el).value).toBe("Summarise this page");
  });

  it("grows the box to fit what it sets", () => {
    const el = mount();
    const box = input(el);
    Object.defineProperty(box, "scrollHeight", { value: 96, configurable: true });

    el.draft = "one\ntwo\nthree\nfour";

    expect(box.style.height).toBe("96px");
  });
});

describe("starters", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("redraws the empty state when the property is set", () => {
    const el = mount({ "data-starters": JSON.stringify(["Old prompt"]) });

    el.starters = ["Summarise this page", "Draft a reply"];

    expect(emptySlotText(el)).not.toContain("Old prompt");
    expect(emptySlotText(el)).toContain("Draft a reply");
    expect(el.starters).toEqual(["Summarise this page", "Draft a reply"]);
    expect(el.getAttribute("data-starters")).toBe(
      JSON.stringify(["Summarise this page", "Draft a reply"]),
    );
  });

  it("redraws the empty state when data-starters changes", () => {
    const el = mount();
    expect(emptySlotText(el)).toBe("");

    el.setAttribute("data-starters", JSON.stringify(["Find an invoice"]));

    expect(emptySlotText(el)).toContain("Find an invoice");
  });

  it("offers none once cleared, by null or an empty list", () => {
    const el = mount({ "data-starters": JSON.stringify(["Find an invoice"]) });
    el.starters = null;
    expect(el.hasAttribute("data-starters")).toBe(false);
    expect(emptySlotText(el)).toBe("");

    el.starters = ["Again"];
    el.starters = [];
    expect(el.hasAttribute("data-starters")).toBe(false);
    expect(emptySlotText(el)).toBe("");
  });

  it("sends a redrawn starter when picked", () => {
    const el = mount();
    const send = vi.spyOn(el, "sendMessage").mockResolvedValue(true);
    el.starters = ["Find an invoice"];
    shadow(el).querySelector<HTMLButtonElement>('slot[name="empty"] button')?.click();
    expect(send).toHaveBeenCalledWith("Find an invoice");
  });

  it("reads back only strings, and none from an attribute that is not a list", () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    expect(el.starters).toEqual([]);
    el.setAttribute("data-starters", JSON.stringify(["a", 2, "b"]));
    expect(el.starters).toEqual(["a", "b"]);
    el.setAttribute("data-starters", JSON.stringify({ prompts: ["a"] }));
    expect(el.starters).toEqual([]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    el.setAttribute("data-starters", "not json");
    expect(el.starters).toEqual([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
});

describe("scrollToLatest()", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  function scrollable(el: AgUiChat): HTMLElement {
    const messages = shadow(el).querySelector<HTMLElement>(".messages");
    if (messages === null) {
      throw new Error("expected a message list");
    }
    Object.defineProperty(messages, "scrollHeight", { value: 1000, configurable: true });
    Object.defineProperty(messages, "clientHeight", { value: 400, configurable: true });
    let top = 0;
    Object.defineProperty(messages, "scrollTop", {
      get: () => top,
      set: (value: number) => {
        top = value;
      },
      configurable: true,
    });
    return messages;
  }

  it("goes to the foot of a transcript the reader scrolled away from", () => {
    const el = mount();
    const messages = scrollable(el);
    messages.scrollTop = 100;
    messages.dispatchEvent(new Event("scroll"));

    el.scrollToLatest();

    expect(messages.scrollTop).toBe(1000);
  });

  it("is what the jump button calls", () => {
    const el = mount();
    const jump = vi.spyOn(el, "scrollToLatest");
    shadow(el).querySelector<HTMLButtonElement>(".jump-latest")?.click();
    expect(jump).toHaveBeenCalledTimes(1);
  });
});
