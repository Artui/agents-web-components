import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG, THREADS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { SessionStorageStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { AgUiThreads } from "../../src/threads/ag_ui_threads.js";
import { defineThreads } from "../../src/threads/define_threads.js";
import type { ThreadRow } from "../../src/threads/types.js";

const LONG = "A conversation about the quarterly numbers and what to do next";

function rowStore(listed: () => readonly ThreadRow[]): ClientConversationStore {
  const inner = new SessionStorageStore("surfaces");
  return {
    threadId: () => inner.threadId(),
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

function rows(count: number): ThreadRow[] {
  return Array.from({ length: count }, (_, index) => ({
    threadId: `t${index}`,
    title: `${LONG} ${index}`,
    updatedAt: Date.now() - 5 * 60 * 1000,
    preview: `${LONG}, with **markdown** and more words than the row can hold`,
    unread: true,
  }));
}

async function mount(
  variant: "list" | "pills",
  width: number,
  listed: () => readonly ThreadRow[],
  attributes: readonly string[],
): Promise<AgUiThreads> {
  const bar = document.createElement("div");
  bar.style.width = `${width}px`;
  const list = document.createElement(THREADS_TAG) as AgUiThreads;
  list.setAttribute("for", "chat");
  list.setAttribute("variant", variant);
  for (const name of attributes) {
    list.setAttribute(name, "");
  }
  bar.append(list);
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.id = "chat";
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "embedded");
  chat.style.height = "200px";
  chat.conversationStore = rowStore(listed);
  const restored = new Promise((resolve) => chat.addEventListener("ag-ui-thread", resolve));
  document.body.append(bar, chat);
  await restored;
  await list.refresh();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return list;
}

function one(list: AgUiThreads, selector: string): HTMLElement {
  return (list.shadowRoot as ShadowRoot).querySelector<HTMLElement>(selector) as HTMLElement;
}

function inside(child: HTMLElement, parent: HTMLElement): void {
  const box = child.getBoundingClientRect();
  const outer = parent.getBoundingClientRect();
  expect(child.offsetWidth).toBeGreaterThan(0);
  expect(box.left).toBeGreaterThanOrEqual(outer.left - 0.5);
  expect(box.right).toBeLessThanOrEqual(outer.right + 0.5);
  expect(box.top).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(box.bottom).toBeLessThanOrEqual(outer.bottom + 0.5);
}

beforeAll(() => {
  defineChat();
  defineThreads();
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
});

describe("row detail in a narrow rail", () => {
  it("puts the time and a cut preview on a line under the title, inside the row", async () => {
    const list = await mount("list", 220, () => rows(1), ["data-row-detail", "data-rename"]);
    const row = one(list, ".row");
    const title = one(list, ".title");
    const time = one(list, ".time");
    const preview = one(list, ".preview");
    const unread = one(list, ".unread");

    for (const part of [title, time, preview, unread]) {
      inside(part, row);
    }
    expect(time.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().bottom - 0.5,
    );
    expect(preview.scrollWidth).toBeGreaterThan(preview.clientWidth);
    expect(getComputedStyle(preview).textOverflow).toBe("ellipsis");
    expect(unread.offsetWidth).toBe(8);
  });
});

describe("rename", () => {
  it.each([
    ["list", 220],
    ["pills", 320],
  ] as const)("keeps rename and delete inside a narrow %s row", async (variant, width) => {
    const list = await mount(variant, width, () => rows(2), ["data-rename"]);
    const row = one(list, ".row");
    const rename = one(list, ".rename");
    const remove = one(list, ".delete");
    one(list, ".row-main").focus();

    inside(rename, row);
    inside(remove, row);
    expect(remove.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      rename.getBoundingClientRect().right - 0.5,
    );
  });

  it.each([
    ["list", 220],
    ["pills", 320],
  ] as const)(
    "draws the field inside the %s row, its other parts out of the layout",
    async (variant, width) => {
      const list = await mount(variant, width, () => rows(1), ["data-rename"]);
      one(list, ".rename").click();
      const row = one(list, ".row");
      const input = one(list, ".rename-input");

      inside(input, row);
      expect(getComputedStyle(one(list, ".row-main")).display).toBe("none");
      expect((list.shadowRoot as ShadowRoot).activeElement).toBe(input);
    },
  );

  it("keeps the edit open, uncommitted, through a redraw", async () => {
    let titles = 0;
    const listed = rows(1);
    const list = await mount("list", 220, () => listed, ["data-rename"]);
    const chat = document.getElementById("chat") as AgUiChat;
    chat.renameThread = () => {
      titles += 1;
    };
    one(list, ".rename").click();
    const input = one(list, ".rename-input") as HTMLInputElement;
    input.value = "Half typed";
    input.dispatchEvent(new Event("input"));
    await list.refresh();

    const redrawn = one(list, ".rename-input") as HTMLInputElement;
    expect(redrawn).not.toBe(input);
    expect(redrawn.value).toBe("Half typed");
    expect(titles).toBe(0);
  });
});
