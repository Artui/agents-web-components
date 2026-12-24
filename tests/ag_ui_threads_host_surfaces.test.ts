import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, THREADS_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { AgUiThreads } from "../src/threads/ag_ui_threads.js";
import { defineThreads } from "../src/threads/define_threads.js";
import type { ThreadRow } from "../src/threads/types.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();
defineThreads();

const MINUTE = 60 * 1000;

function rowStore(listed: () => readonly ThreadRow[]): ClientConversationStore {
  const inner = new SessionStorageStore("surfaces");
  return {
    threadId: () => inner.threadId(),
    newThread: () => inner.newThread(),
    loadMessages: (id) => inner.loadMessages(id),
    saveMessages: (id, messages) => inner.saveMessages(id, messages),
    loadCheckpoint: (id) => inner.loadCheckpoint(id),
    saveCheckpoint: (id, checkpoint) => inner.saveCheckpoint(id, checkpoint),
    clear: (id) => inner.clear(id),
    listThreads: () => Promise.resolve([...listed()]),
    setActiveThread: (id) => inner.setActiveThread(id),
    renameThread: (id, title) => inner.renameThread(id, title),
  };
}

function rowOf(threadId: string, extra: Partial<ThreadRow> = {}): ThreadRow {
  return { threadId, title: threadId, updatedAt: Date.now(), preview: "", ...extra };
}

async function mount(
  listed: readonly ThreadRow[] | (() => readonly ThreadRow[]),
  attributes: readonly string[] = [],
): Promise<{ chat: AgUiChat; list: AgUiThreads }> {
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.id = "chat";
  chat.setAttribute("endpoint", "/agent/");
  chat.conversationStore = rowStore(typeof listed === "function" ? listed : () => listed);
  chat.agentFactory = () => makeFakeAgent({ script: () => undefined }).agent;
  const list = document.createElement(THREADS_TAG) as AgUiThreads;
  list.setAttribute("for", "chat");
  for (const name of attributes) {
    list.setAttribute(name, "");
  }
  document.body.append(list, chat);
  await flush();
  await list.refresh();
  return { chat, list };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

function shadow(list: AgUiThreads): ShadowRoot {
  return list.shadowRoot as ShadowRoot;
}

function row(list: AgUiThreads, threadId: string): HTMLLIElement {
  const found = shadow(list).querySelector<HTMLLIElement>(`.row[data-thread-id="${threadId}"]`);
  if (found === null) {
    throw new Error(`expected a row for ${threadId}`);
  }
  return found;
}

beforeEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  sessionStorage.clear();
});

describe("row detail", () => {
  it("draws the time, the plain preview and an unread mark under data-row-detail", async () => {
    const listed = [
      rowOf("t1", {
        updatedAt: Date.now() - 5 * MINUTE,
        preview: "The **total** is [ten](https://example.com)",
        unread: true,
        status: "running",
      }),
    ];
    const { list } = await mount(listed, ["data-row-detail"]);
    const item = row(list, "t1");
    expect(item.querySelector('[part~="row-time"]')?.textContent).toBe("5m ago");
    expect(item.querySelector('[part~="row-preview"]')?.textContent).toBe("The total is ten");
    expect(item.querySelector('[part~="row-unread"]')?.textContent).toBe("Unread");
    expect(item.querySelector('[part~="mark-running"]')).not.toBeNull();
    expect(item.querySelector('[part~="mark-unread"]')).toBeNull();
  });

  it("gives an unread row under detail its dot and no text mark", async () => {
    const { list } = await mount([rowOf("t1", { unread: true })], ["data-row-detail"]);
    const item = row(list, "t1");
    expect(item.querySelector('[part~="row-unread"]')?.textContent).toBe("Unread");
    expect(item.querySelector('[part~="mark-unread"]')).toBeNull();
    expect(item.querySelector(".mark")).toBeNull();
    expect(item.dataset["status"]).toBeUndefined();
  });

  it("draws none of it without the attribute, and redraws when it is set", async () => {
    const listed = [rowOf("t1", { preview: "hello", unread: true })];
    const { list } = await mount(listed);
    expect(row(list, "t1").querySelector('[part~="row-time"]')).toBeNull();
    expect(row(list, "t1").querySelector('[part~="row-preview"]')).toBeNull();
    expect(row(list, "t1").querySelector('[part~="mark-unread"]')).not.toBeNull();
    list.toggleAttribute("data-row-detail", true);
    expect(row(list, "t1").querySelector('[part~="row-preview"]')?.textContent).toBe("hello");
    expect(list.rowDetail).toBe(true);
    list.rowDetail = false;
    expect(list.hasAttribute("data-row-detail")).toBe(false);
    list.rowDetail = true;
    expect(list.hasAttribute("data-row-detail")).toBe(true);
  });

  it("leaves out an empty preview and an unread mark the row does not carry", async () => {
    const { list } = await mount([rowOf("t1")], ["data-row-detail"]);
    expect(row(list, "t1").querySelector('[part~="row-time"]')?.textContent).toBe("just now");
    expect(row(list, "t1").querySelector('[part~="row-preview"]')).toBeNull();
    expect(row(list, "t1").querySelector('[part~="row-unread"]')).toBeNull();
  });

  it("cuts a long preview to a hundred characters", async () => {
    const long = `${"word ".repeat(40)}end`;
    const { list } = await mount([rowOf("t1", { preview: long })], ["data-row-detail"]);
    const drawn = row(list, "t1").querySelector('[part~="row-preview"]')?.textContent ?? "";
    expect(drawn).toHaveLength(100);
    expect(drawn.endsWith("…")).toBe(true);
  });

  it("formats the time through the chat's formatRelativeTime, and its own strings without one", async () => {
    const at = Date.now() - 3 * 60 * MINUTE;
    const { chat, list } = await mount([rowOf("t1", { updatedAt: at })], ["data-row-detail"]);
    const time = (): string | null | undefined =>
      row(list, "t1").querySelector('[part~="row-time"]')?.textContent;
    list.strings = { hoursAgo: "vor {n} Std." };
    expect(time()).toBe("vor 3 Std.");
    chat.formatRelativeTime = (timestamp) => `at ${timestamp}`;
    await list.refresh();
    expect(time()).toBe(`at ${at}`);
  });

  it("buckets the built-in time by minute, hour, day and week, and reads a bad stamp as just now", async () => {
    const now = Date.now();
    const listed = [
      rowOf("m", { updatedAt: now - 2 * MINUTE }),
      rowOf("h", { updatedAt: now - 2 * 60 * MINUTE }),
      rowOf("d", { updatedAt: now - 2 * 24 * 60 * MINUTE }),
      rowOf("w", { updatedAt: now - 21 * 24 * 60 * MINUTE }),
      rowOf("n", { updatedAt: Number.NaN }),
    ];
    const { list } = await mount(listed, ["data-row-detail"]);
    const times = ["m", "h", "d", "w", "n"].map(
      (id) => row(list, id).querySelector('[part~="row-time"]')?.textContent,
    );
    expect(times).toEqual(["2m ago", "2h ago", "2d ago", "3w ago", "just now"]);
  });

  it("draws no detail on pills", async () => {
    const { list } = await mount([rowOf("t1", { preview: "hello" })], ["data-row-detail"]);
    list.setAttribute("variant", "pills");
    expect(row(list, "t1").querySelector('[part~="row-preview"]')).toBeNull();
    expect(row(list, "t1").querySelector('[part~="mark-unread"]')).toBeNull();
  });
});

describe("renderRow", () => {
  it("puts the hook's node in the row's button, keeping selection and delete", async () => {
    const { chat, list } = await mount([rowOf("t1"), rowOf("t2", { title: "Second" })]);
    const switched = vi.spyOn(chat, "switchThread").mockResolvedValue(undefined);
    const seen: string[] = [];
    list.renderRow = (thread) => {
      seen.push(thread.threadId);
      const node = document.createElement("strong");
      node.className = "custom";
      node.textContent = `custom ${thread.title}`;
      return node;
    };
    expect(seen).toEqual(["t1", "t2"]);
    const item = row(list, "t2");
    const main = item.querySelector<HTMLButtonElement>(".row-main");
    expect(main?.querySelector(".custom")?.textContent).toBe("custom Second");
    expect(main?.querySelector(".title")).toBeNull();
    main?.click();
    expect(switched).toHaveBeenCalledWith("t2");
    item.querySelector<HTMLButtonElement>(".delete")?.click();
    expect(row(list, "t2").querySelector(".confirm")).not.toBeNull();
  });

  it("draws the built-in row where the hook returns null, and again once it is cleared", async () => {
    const { list } = await mount([rowOf("t1"), rowOf("t2")]);
    list.renderRow = (thread) =>
      thread.threadId === "t1" ? document.createTextNode("custom") : null;
    expect(row(list, "t1").querySelector(".row-main")?.textContent).toBe("custom");
    expect(row(list, "t2").querySelector(".title")?.textContent).toBe("t2");
    list.renderRow = null;
    expect(list.renderRow).toBeNull();
    expect(row(list, "t1").querySelector(".title")?.textContent).toBe("t1");
  });
});

describe("empty slot", () => {
  it("holds the empty text as the fallback of a slot named empty", async () => {
    const { list } = await mount([]);
    const empty = shadow(list).querySelector<HTMLElement>('[part="empty"]');
    const slot = empty?.querySelector<HTMLSlotElement>('slot[name="empty"]');
    expect(empty?.hidden).toBe(false);
    expect(slot?.textContent).toBe("No conversations yet");
    const prompt = document.createElement("div");
    prompt.slot = "empty";
    prompt.textContent = "Start your first conversation";
    list.append(prompt);
    expect(slot?.assignedElements()).toEqual([prompt]);
    list.strings = { empty: "Nichts" };
    expect(slot?.textContent).toBe("Nichts");
  });
});

describe("rename", () => {
  it("draws no rename control without data-rename", async () => {
    const { list } = await mount([rowOf("t1")]);
    expect(row(list, "t1").querySelector(".rename")).toBeNull();
  });

  it("renames a row through the chat's renameThread, retitling the row and the chat", async () => {
    let listed = [rowOf("t1", { title: "Old" }), rowOf("t2", { title: "Other" })];
    const { chat, list } = await mount(() => listed, ["data-rename"]);
    await chat.switchThread("t1");
    await list.refresh();
    const renamed = vi.spyOn(chat, "renameThread");
    const rename = row(list, "t1").querySelector<HTMLButtonElement>(".rename");
    expect(rename?.getAttribute("aria-label")).toBe("Rename Old");
    expect(rename?.getAttribute("part")).toBe("rename");
    rename?.click();
    const input = row(list, "t1").querySelector<HTMLInputElement>(".rename-input");
    expect(input?.value).toBe("Old");
    expect(input?.getAttribute("part")).toBe("rename-input");
    expect(input?.getAttribute("aria-label")).toBe("Conversation title");
    expect(shadow(list).activeElement).toBe(input);
    expect(row(list, "t1").querySelector<HTMLElement>(".row-main")?.hidden).toBe(true);
    (input as HTMLInputElement).value = "  New title  ";
    input?.dispatchEvent(new Event("input"));
    listed = [rowOf("t1", { title: "New title" }), rowOf("t2", { title: "Other" })];
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    expect(renamed).toHaveBeenCalledWith("t1", "New title");
    expect(row(list, "t1").querySelector(".title")?.textContent).toBe("New title");
    expect(row(list, "t2").querySelector(".title")?.textContent).toBe("Other");
    expect(shadow(list).activeElement).toBe(row(list, "t1").querySelector(".rename"));
    await list.refresh();
    expect(row(list, "t1").querySelector(".title")?.textContent).toBe("New title");
  });

  it("cancels on Escape and on an unchanged or empty title, and commits once on blur", async () => {
    const { chat, list } = await mount([rowOf("t1", { title: "Old" })], ["data-rename"]);
    const renamed = vi.spyOn(chat, "renameThread");
    const open = (): HTMLInputElement => {
      row(list, "t1").querySelector<HTMLButtonElement>(".rename")?.click();
      return row(list, "t1").querySelector<HTMLInputElement>(".rename-input") as HTMLInputElement;
    };
    let input = open();
    input.value = "Other";
    const cancelKey = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    input.dispatchEvent(cancelKey);
    expect(cancelKey.defaultPrevented).toBe(true);
    expect(row(list, "t1").querySelector(".rename-input")).toBeNull();
    input = open();
    input.value = "   ";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    input = open();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    input.dispatchEvent(new FocusEvent("blur"));
    expect(renamed).not.toHaveBeenCalled();
    input = open();
    input.value = "Blurred";
    input.dispatchEvent(new FocusEvent("blur"));
    input.dispatchEvent(new FocusEvent("blur"));
    expect(renamed).toHaveBeenCalledTimes(1);
    expect(renamed).toHaveBeenCalledWith("t1", "Blurred");
  });

  it("keeps the typed title through a redraw, and drops the edit when the row leaves", async () => {
    let listed = [rowOf("t1", { title: "Old" }), rowOf("t2")];
    const { list } = await mount(() => listed, ["data-rename"]);
    row(list, "t1").querySelector<HTMLButtonElement>(".rename")?.click();
    const input = row(list, "t1").querySelector<HTMLInputElement>(".rename-input");
    (input as HTMLInputElement).value = "Half typed";
    input?.dispatchEvent(new Event("input"));
    await list.refresh();
    const redrawn = row(list, "t1").querySelector<HTMLInputElement>(".rename-input");
    expect(redrawn).not.toBe(input);
    expect(redrawn?.value).toBe("Half typed");
    expect(shadow(list).activeElement).toBe(redrawn);
    listed = [rowOf("t2")];
    await list.refresh();
    listed = [rowOf("t1", { title: "Old" }), rowOf("t2")];
    await list.refresh();
    expect(row(list, "t1").querySelector(".rename-input")).toBeNull();
  });

  it("closes the open field when data-rename is turned off", async () => {
    const { list } = await mount([rowOf("t1", { title: "Old" })], ["data-rename"]);
    row(list, "t1").querySelector<HTMLButtonElement>(".rename")?.click();
    expect(row(list, "t1").querySelector(".rename-input")).not.toBeNull();
    list.rename = false;
    expect(row(list, "t1").querySelector(".rename-input")).toBeNull();
    expect(row(list, "t1").querySelector(".row-main")?.hasAttribute("hidden")).toBe(false);
  });

  it("draws no rename control for a chat without renameThread, and closes an open field", async () => {
    const { chat, list } = await mount([rowOf("t1", { title: "Old" })], ["data-rename"]);
    row(list, "t1").querySelector<HTMLButtonElement>(".rename")?.click();
    const input = row(list, "t1").querySelector<HTMLInputElement>(".rename-input");
    expect(input).not.toBeNull();
    Object.defineProperty(chat, "renameThread", { value: undefined, configurable: true });
    (input as HTMLInputElement).value = "New";
    input?.dispatchEvent(new Event("blur"));
    expect(row(list, "t1").querySelector(".rename-input")).toBeNull();
    expect(row(list, "t1").querySelector(".rename")).toBeNull();
    expect(row(list, "t1").querySelector(".delete")).not.toBeNull();
  });

  it("closes an open field when the chat loses renameThread before the next draw", async () => {
    const { chat, list } = await mount([rowOf("t1", { title: "Old" })], ["data-rename"]);
    row(list, "t1").querySelector<HTMLButtonElement>(".rename")?.click();
    Object.defineProperty(chat, "renameThread", { value: undefined, configurable: true });
    await list.refresh();
    expect(row(list, "t1").querySelector(".rename-input")).toBeNull();
    expect(row(list, "t1").querySelector(".rename")).toBeNull();
  });

  it("puts a rename control on a pill too, and names it from the strings", async () => {
    const { list } = await mount([rowOf("t1", { title: "" })], ["data-rename"]);
    list.setAttribute("variant", "pills");
    list.strings = { rename: "Umbenennen {title}" };
    const rename = row(list, "t1").querySelector(".rename");
    expect(rename?.getAttribute("aria-label")).toBe("Umbenennen New conversation");
    expect(list.rename).toBe(true);
    list.rename = false;
    expect(row(list, "t1").querySelector(".rename")).toBeNull();
    list.rename = true;
    expect(list.hasAttribute("data-rename")).toBe(true);
  });
});

describe("row time tick", () => {
  const NOW = Date.parse("2026-12-10T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date", "setInterval", "clearInterval"] });
  });

  afterEach(() => {
    document.body.replaceChildren();
    Reflect.deleteProperty(document, "hidden");
    vi.useRealTimers();
  });

  function setHidden(hidden: boolean): void {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  function time(list: AgUiThreads, threadId = "t1"): string | null | undefined {
    return row(list, threadId).querySelector('[part~="row-time"]')?.textContent;
  }

  const fourMinutesOld = (): readonly ThreadRow[] => [rowOf("t1", { updatedAt: NOW - 4 * MINUTE })];

  it("moves a row's time on with the clock, without a change in the store", async () => {
    const { list } = await mount(fourMinutesOld(), ["data-row-detail"]);
    expect(time(list)).toBe("4m ago");
    vi.advanceTimersByTime(MINUTE);
    expect(time(list)).toBe("5m ago");
    list.strings = { minutesAgo: "vor {n} Min." };
    vi.advanceTimersByTime(MINUTE);
    expect(time(list)).toBe("vor 6 Min.");
  });

  it("writes the time through the chat's formatter, as the draw does", async () => {
    const { chat, list } = await mount(fourMinutesOld(), ["data-row-detail"]);
    chat.formatRelativeTime = (at) => `${(Date.now() - at) / MINUTE} minutes`;
    vi.advanceTimersByTime(MINUTE);
    expect(time(list)).toBe("5 minutes");
  });

  it("reads no store, makes no request and keeps the focus and an open rename", async () => {
    let listings = 0;
    const listed = [...fourMinutesOld(), rowOf("t2", { updatedAt: NOW - 4 * MINUTE })];
    const { list } = await mount(() => {
      listings += 1;
      return listed;
    }, ["data-row-detail", "data-rename"]);
    row(list, "t1").querySelector<HTMLButtonElement>(".rename")?.click();
    const input = row(list, "t1").querySelector<HTMLInputElement>(".rename-input");
    (input as HTMLInputElement).value = "Half typed";
    input?.dispatchEvent(new Event("input"));
    const other = row(list, "t2");
    const request = vi.spyOn(globalThis, "fetch");
    const read = listings;
    vi.advanceTimersByTime(MINUTE);
    await flush();
    expect(time(list, "t2")).toBe("5m ago");
    expect(row(list, "t2")).toBe(other);
    expect(row(list, "t1").querySelector(".rename-input")).toBe(input);
    expect(input?.value).toBe("Half typed");
    expect(shadow(list).activeElement).toBe(input);
    expect(listings).toBe(read);
    expect(request).not.toHaveBeenCalled();
  });

  it("leaves what a host's renderer drew to the host, and runs no timer for it", async () => {
    const { list } = await mount(fourMinutesOld(), ["data-row-detail"]);
    list.renderRow = () => {
      const own = document.createElement("span");
      own.setAttribute("part", "row-time");
      own.textContent = "mine";
      return own;
    };
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(MINUTE);
    expect(time(list)).toBe("mine");
  });

  it("runs one timer only while a row draws its time", async () => {
    let listed: readonly ThreadRow[] = [];
    const { list } = await mount(() => listed, ["data-row-detail"]);
    expect(vi.getTimerCount()).toBe(0);
    listed = fourMinutesOld();
    await list.refresh();
    await list.refresh();
    expect(vi.getTimerCount()).toBe(1);
    list.variant = "pills";
    expect(vi.getTimerCount()).toBe(0);
    list.variant = "list";
    expect(vi.getTimerCount()).toBe(1);
    listed = [];
    await list.refresh();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves no timer behind once off the page, and starts again when put back", async () => {
    const { list } = await mount(fourMinutesOld(), ["data-row-detail"]);
    list.remove();
    expect(vi.getTimerCount()).toBe(0);
    setHidden(true);
    setHidden(false);
    expect(vi.getTimerCount()).toBe(0);
    document.body.append(list);
    await list.refresh();
    expect(vi.getTimerCount()).toBe(1);
  });

  it("starts no timer for rows listed off the page, until the list is on it", async () => {
    const { chat } = await mount(fourMinutesOld());
    const off = document.createElement(THREADS_TAG) as AgUiThreads;
    off.rowDetail = true;
    off.chat = chat;
    await off.refresh();
    expect(time(off)).toBe("4m ago");
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(30 * MINUTE);
    document.body.append(off);
    expect(time(off)).toBe("34m ago");
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(MINUTE);
    expect(time(off)).toBe("35m ago");
  });

  it("keeps to its minute when the list is drawn again within it", async () => {
    const { list } = await mount(fourMinutesOld(), ["data-row-detail"]);
    vi.advanceTimersByTime(20_000);
    await list.refresh();
    expect(time(list)).toBe("4m ago");
    vi.advanceTimersByTime(MINUTE - 20_000);
    expect(time(list)).toBe("5m ago");
  });

  it("does not tick while the page is hidden, and ticks once when it is shown", async () => {
    const { list } = await mount(fourMinutesOld(), ["data-row-detail"]);
    setHidden(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(3 * MINUTE);
    expect(time(list)).toBe("4m ago");
    setHidden(false);
    expect(time(list)).toBe("7m ago");
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(MINUTE);
    expect(time(list)).toBe("8m ago");
  });

  it("waits for a page that was hidden when the rows were drawn", async () => {
    setHidden(true);
    const { list } = await mount(fourMinutesOld(), ["data-row-detail"]);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(MINUTE);
    setHidden(false);
    expect(time(list)).toBe("5m ago");
    expect(vi.getTimerCount()).toBe(1);
  });
});
