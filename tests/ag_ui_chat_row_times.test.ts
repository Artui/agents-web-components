import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ThreadMeta } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

const MINUTE = 60_000;
const NOW = Date.parse("2026-12-10T12:00:00Z");
const STARTED = new Date(NOW - 4 * MINUTE).toISOString();

const THREADS: readonly ThreadMeta[] = ["t1", "t2"].map((threadId) => ({
  threadId,
  title: `Title ${threadId}`,
  updatedAt: NOW - 4 * MINUTE,
  preview: "",
}));

const RUNS = [
  { run_id: "worded", preview: "What sold best?" },
  { run_id: "wordless" },
  { run_id: "undated", started_at: null },
].map((run) => ({
  thread_id: "t1",
  parent_run_id: null,
  started_at: STARTED,
  continuable: true,
  ...run,
}));

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "setInterval", "clearInterval"] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ runs: RUNS }) })),
  );
});

afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(document, "hidden");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    await Promise.resolve();
  }
}

async function mount(threads: readonly ThreadMeta[] = THREADS) {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-runs-url", "/agent/runs/");
  el.agentFactory = () => makeFakeAgent({ script: (emit) => emit.runEnd() }).agent;
  const listThreads = vi.fn(() => Promise.resolve(threads));
  el.conversationStore = {
    threadId: () => "t1",
    loadMessages: () => Promise.resolve(null),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads,
    setActiveThread: () => {},
    renameThread: () => {},
  };
  document.body.append(el);
  await flush();
  return { el, listThreads };
}

function all<T extends HTMLElement>(el: AgUiChat, selector: string): T[] {
  return [...(el.shadowRoot as ShadowRoot).querySelectorAll<T>(selector)];
}

function texts(el: AgUiChat, selector: string): (string | null)[] {
  return all(el, selector).map((part) => part.textContent);
}

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}

const surfaces = [
  {
    name: "the thread drawer",
    open: (el: AgUiChat) => el.openThreads(),
    close: (el: AgUiChat) => el.closeThreads(),
    time: (el: AgUiChat) => texts(el, ".drawer-row-time")[0],
  },
  {
    name: "the checkpoint menu",
    open: (el: AgUiChat) => el.openCheckpoints(),
    close: (el: AgUiChat) => el.closeCheckpoints(),
    time: (el: AgUiChat) => texts(el, ".checkpoint-time")[0],
  },
];

describe.each(surfaces)("the times in $name", ({ open, close, time }) => {
  it("move on with the clock while it is open, without a request", async () => {
    const { el, listThreads } = await mount();
    open(el);
    await flush();
    expect(time(el)).toBe("4m ago");
    const asked = vi.mocked(fetch).mock.calls.length;
    const listed = listThreads.mock.calls.length;
    vi.advanceTimersByTime(MINUTE);
    await flush();
    expect(time(el)).toBe("5m ago");
    expect(vi.mocked(fetch).mock.calls).toHaveLength(asked);
    expect(listThreads.mock.calls).toHaveLength(listed);
  });

  it("go through the host's formatter", async () => {
    const { el } = await mount();
    el.formatRelativeTime = (at) => `${(Date.now() - at) / MINUTE} minutes`;
    open(el);
    await flush();
    vi.advanceTimersByTime(MINUTE);
    expect(time(el)).toBe("5 minutes");
  });

  it("read the host's formatter each time, so one set while it is open is used a minute later", async () => {
    const { el } = await mount();
    open(el);
    await flush();
    el.formatRelativeTime = (at) => `vor ${(Date.now() - at) / MINUTE} Minuten`;
    vi.advanceTimersByTime(MINUTE);
    expect(time(el)).toBe("vor 5 Minuten");
    el.formatRelativeTime = null;
    vi.advanceTimersByTime(MINUTE);
    expect(time(el)).toBe("6m ago");
  });

  it("leave no timer once it is closed, and are written at once when it opens again", async () => {
    const { el } = await mount();
    expect(vi.getTimerCount()).toBe(0);
    open(el);
    await flush();
    expect(vi.getTimerCount()).toBe(1);
    close(el);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(3 * MINUTE);
    expect(time(el)).toBe("4m ago");
    open(el);
    expect(time(el)).toBe("7m ago");
    expect(vi.getTimerCount()).toBe(1);
  });

  it("leave no timer once the chat is off the page, and move on when it is put back", async () => {
    const { el } = await mount();
    open(el);
    await flush();
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    setHidden(true);
    setHidden(false);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(3 * MINUTE);
    document.body.append(el);
    await flush();
    expect(time(el)).toBe("7m ago");
    vi.advanceTimersByTime(MINUTE);
    expect(time(el)).toBe("8m ago");
  });

  it("start no timer for rows drawn after the chat left the page", async () => {
    const { el, listThreads } = await mount();
    let answer!: () => void;
    const gate = new Promise<void>((resolve) => {
      answer = resolve;
    });
    listThreads.mockImplementation(async () => {
      await gate;
      return THREADS;
    });
    vi.mocked(fetch).mockImplementation(async () => {
      await gate;
      return Response.json({ runs: RUNS });
    });
    open(el);
    el.remove();
    answer();
    await vi.waitFor(() => expect(time(el)).toBe("4m ago"));
    await flush();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("forget the rows a redraw replaced", async () => {
    const { el } = await mount();
    const format = vi.fn(() => "earlier");
    el.formatRelativeTime = format;
    open(el);
    await flush();
    format.mockClear();
    vi.advanceTimersByTime(MINUTE);
    const perTick = format.mock.calls.length;
    close(el);
    open(el);
    await flush();
    format.mockClear();
    vi.advanceTimersByTime(MINUTE);

    expect(perTick).toBe(2);
    expect(format).toHaveBeenCalledTimes(perTick);
  });
});

describe("the parts the tick writes", () => {
  it("keep the drawer's rows, the focus and an open rename", async () => {
    const { el } = await mount();
    el.openThreads();
    await flush();
    const rows = all(el, ".drawer-row");
    all(el, ".drawer-row-rename")[0]?.click();
    const input = all<HTMLInputElement>(el, ".drawer-rename-input")[0] as HTMLInputElement;
    input.value = "Half typed";
    vi.advanceTimersByTime(MINUTE);
    await flush();
    expect(texts(el, ".drawer-row-time")).toEqual(["5m ago"]);
    expect(all(el, ".drawer-row")).toEqual(rows);
    expect(all(el, ".drawer-rename-input")).toEqual([input]);
    expect(input.value).toBe("Half typed");
    expect((el.shadowRoot as ShadowRoot).activeElement).toBe(input);
    expect(all(el, ".drawer-row-time")[0]?.className).toBe("drawer-row-time");
    expect(all(el, ".drawer-row-time")[0]?.getAttribute("part")).toBe("drawer-row-time");
  });

  it("are a checkpoint's label too where the time is its label, and never its words", async () => {
    const { el } = await mount();
    el.openCheckpoints();
    await flush();
    const button = all(el, ".checkpoint-action")[0] as HTMLElement;
    button.focus();
    vi.advanceTimersByTime(MINUTE);
    expect(texts(el, ".checkpoint-label")).toEqual(["What sold best?", "5m ago", "undated"]);
    expect(texts(el, ".checkpoint-time")).toEqual(["5m ago"]);
    expect((el.shadowRoot as ShadowRoot).activeElement).toBe(button);
    expect(all(el, ".checkpoint-time")[0]?.className).toBe("checkpoint-time");
    expect(all(el, ".checkpoint-time")[0]?.getAttribute("part")).toBe("checkpoint-time");
    expect(all(el, ".checkpoint-label")[1]?.className).toBe("checkpoint-label");
    expect(all(el, ".checkpoint-label")[1]?.getAttribute("part")).toBe("checkpoint-label");
  });

  it("need no timer in an empty drawer", async () => {
    const { el } = await mount([]);
    el.openThreads();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
  });
});
