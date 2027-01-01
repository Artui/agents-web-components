/**
 * The row picked in `<ag-ui-threads>`, which is marked as busy until its conversation is on screen.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  THREAD_EVENT,
  THREAD_TITLE_EVENT,
  THREADS_CHANGE_EVENT,
  THREADS_SELECT_EVENT,
  THREADS_TAG,
} from "../src/constants.js";
import type { AgUiThreads } from "../src/threads/ag_ui_threads.js";
import { defineThreads } from "../src/threads/define_threads.js";
import type { ThreadRow, ThreadsChat } from "../src/threads/types.js";

const ROWS: readonly ThreadRow[] = ["a", "b", "c"].map((threadId) => ({
  threadId,
  title: threadId,
  updatedAt: 1,
  preview: "",
}));

beforeAll(() => {
  defineThreads();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

async function mount(attributes: Record<string, string> = {}) {
  const switches: { threadId: string; open: () => void; fail: () => void }[] = [];
  const chat = Object.assign(document.createElement("div"), {
    threadId: "z",
    conversationStore: { listThreads: async () => ROWS },
    deleteThread: () => {},
    switchThread: (threadId: string) =>
      new Promise<void>((open, reject) => {
        switches.push({ threadId, open, fail: () => reject(new Error("down")) });
      }),
  }) as unknown as ThreadsChat;
  const list = document.createElement(THREADS_TAG) as AgUiThreads;
  for (const [name, value] of Object.entries(attributes)) {
    list.setAttribute(name, value);
  }
  list.chat = chat;
  document.body.append(list, chat);
  await list.refresh();
  const root = list.shadowRoot as ShadowRoot;
  return {
    chat,
    list,
    switches,
    pick: (threadId: string) =>
      root.querySelector<HTMLElement>(`[data-thread-id="${threadId}"] .row-main`)?.click(),
    /** The rows that show a busy mark, and what each says. */
    marks: () =>
      [...root.querySelectorAll<HTMLElement>('[part="row-opening"]:not(:empty)')].map(
        (mark) => `${mark.closest<HTMLElement>(".row")?.dataset["threadId"]}: ${mark.textContent}`,
      ),
  };
}

describe("the row picked", () => {
  it("is busy after 300 ms, until its conversation is open", async () => {
    const { pick, marks, switches } = await mount();
    pick("a");
    await wait(299);
    expect(marks()).toEqual([]);
    await wait(1);
    expect(marks()).toEqual(["a: Opening"]);

    switches[0]?.open();
    await wait(0);
    expect(marks()).toEqual([]);
  });

  it("flashes nothing when the conversation opens sooner", async () => {
    const { pick, marks, switches } = await mount();
    pick("a");
    await wait(200);
    switches[0]?.open();
    await wait(1000);
    expect(marks()).toEqual([]);
  });

  it("is done once the chat reports the conversation, though a run it resumes goes on", async () => {
    const { chat, pick, marks } = await mount();
    pick("a");
    await wait(300);
    chat.dispatchEvent(new CustomEvent(THREAD_TITLE_EVENT));
    await wait(0);
    expect(marks()).toEqual(["a: Opening"]);

    chat.dispatchEvent(new CustomEvent(THREAD_EVENT));
    await wait(0);
    expect(marks()).toEqual([]);
  });

  it("is done when the conversation does not load", async () => {
    const { pick, marks, switches } = await mount();
    pick("a");
    await wait(300);
    switches[0]?.fail();
    await wait(0);
    expect(marks()).toEqual([]);
  });

  it("gives the mark to the one picked after it, which its own end does not take away", async () => {
    const { pick, marks, switches } = await mount();
    pick("a");
    await wait(300);
    pick("b");
    expect(marks()).toEqual([]);
    await wait(300);
    expect(marks()).toEqual(["b: Opening"]);

    switches[0]?.open();
    await wait(0);
    expect(marks()).toEqual(["b: Opening"]);
    switches[1]?.open();
    await wait(0);
    expect(marks()).toEqual([]);
  });

  it("keeps the mark when it is picked again", async () => {
    const { pick, marks } = await mount();
    pick("a");
    await wait(300);
    pick("a");
    expect(marks()).toEqual(["a: Opening"]);
  });

  it.each([{}, { variant: "pills" }, { "data-row-detail": "" }])(
    "keeps the mark through a new list, with %o",
    async (attributes: Record<string, string>) => {
      const { list, pick, marks } = await mount(attributes);
      pick("a");
      await list.refresh();
      await wait(300);
      await list.refresh();
      expect(marks()).toEqual(["a: Opening"]);
    },
  );

  it("keeps the mark while the list is read again, and when that fails", async () => {
    const { chat, list, pick, marks, switches } = await mount();
    let fail = (): void => {};
    chat.conversationStore.listThreads = () =>
      new Promise((_resolve, reject) => {
        fail = () => reject(new Error("down"));
      });
    pick("a");
    await wait(300);
    void list.refresh();
    await wait(1000);
    expect(marks()).toEqual(["a: Opening"]);

    fail();
    await wait(0);
    expect(list.shadowRoot?.querySelector(".load-failure")).not.toBeNull();
    expect(marks()).toEqual(["a: Opening"]);
    switches[0]?.open();
    await wait(0);
    expect(marks()).toEqual([]);
  });

  it("has it beside a host's own content, in the host's words", async () => {
    const { list, pick, marks } = await mount();
    list.renderRow = (row) => document.createTextNode(row.title);
    list.strings = { opening: "Un momento" };
    pick("a");
    await wait(300);
    expect(marks()).toEqual(["a: Un momento"]);
  });

  it("is not marked when the host opens it itself", async () => {
    const { list, pick, marks, switches } = await mount();
    list.addEventListener(THREADS_SELECT_EVENT, (event) => event.preventDefault());
    pick("a");
    await wait(300);
    expect(marks()).toEqual([]);
    expect(switches).toEqual([]);
  });

  it("is opened though a listener took its row off the list", async () => {
    const { chat, list, pick, marks, switches } = await mount();
    list.addEventListener(THREADS_SELECT_EVENT, () => {
      chat.dispatchEvent(new CustomEvent(THREADS_CHANGE_EVENT, { detail: { threads: [] } }));
    });
    pick("a");
    await wait(300);
    expect(switches.map(({ threadId }) => threadId)).toEqual(["a"]);
    expect(marks()).toEqual([]);
  });

  it("is forgotten when a listener takes the chat away, and when the list leaves the page", async () => {
    const { chat, list, pick, marks, switches } = await mount();
    pick("a");
    await wait(300);
    list.remove();
    document.body.append(list);
    await list.refresh();
    expect(marks()).toEqual([]);

    list.addEventListener(THREADS_SELECT_EVENT, () => {
      list.chat = null;
    });
    pick("b");
    await wait(300);
    expect(switches).toHaveLength(1);
    list.chat = chat;
    await list.refresh();
    expect(marks()).toEqual([]);
  });
});
