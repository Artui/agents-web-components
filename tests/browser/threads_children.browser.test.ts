import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { THREADS_CHANGE_EVENT, THREADS_TAG } from "../../src/constants.js";
import type { AgUiThreads } from "../../src/threads/ag_ui_threads.js";
import { defineThreads } from "../../src/threads/define_threads.js";
import type { ThreadRow, ThreadsChat } from "../../src/threads/types.js";

/**
 * Child sessions in `<ag-ui-threads>`, laid out: a rail steps a child in from
 * its parent on the side the page reads from, a bar keeps its one line, and a
 * redraw that moves a row into a group blurs and commits nothing.
 */

const LONG = "A conversation about the quarterly numbers and what to do next";

function thread(id: string, parent?: string): ThreadRow {
  const row: ThreadRow = {
    threadId: id,
    title: `${LONG} ${id}`,
    preview: LONG,
    updatedAt: Date.now(),
  };
  return parent === undefined ? row : { ...row, parent: { threadId: parent, scope: null } };
}

const FAMILY = [thread("g", "c"), thread("c", "p"), thread("p"), thread("o")];

let renamed: string[] = [];

async function mount(
  rows: readonly ThreadRow[],
  width: number,
  options: { readonly variant?: "list" | "pills"; readonly dir?: "ltr" | "rtl" } = {},
): Promise<{ list: AgUiThreads; push: (rows: readonly ThreadRow[]) => void }> {
  const chat = Object.assign(document.createElement("div"), {
    threadId: "o",
    conversationStore: { listThreads: () => Promise.resolve([...rows]) },
    switchThread: () => Promise.resolve(),
    deleteThread: () => undefined,
    renameThread: (_id: string, title: string) => {
      renamed.push(title);
    },
  }) as unknown as ThreadsChat;
  const bar = document.createElement("div");
  bar.style.width = `${width}px`;
  bar.dir = options.dir ?? "ltr";
  const list = document.createElement(THREADS_TAG) as AgUiThreads;
  list.variant = options.variant ?? "list";
  list.rowDetail = true;
  list.rename = true;
  bar.append(list);
  document.body.append(chat, bar);
  list.chat = chat;
  await list.refresh();
  const push = (next: readonly ThreadRow[]): void => {
    chat.dispatchEvent(new CustomEvent(THREADS_CHANGE_EVENT, { detail: { threads: next } }));
  };
  return { list, push };
}

function part(list: AgUiThreads, threadId: string, selector = ""): HTMLElement {
  return (list.shadowRoot as ShadowRoot).querySelector<HTMLElement>(
    `.row[data-thread-id="${threadId}"] ${selector}`,
  ) as HTMLElement;
}

function box(list: AgUiThreads, threadId: string): DOMRect {
  return part(list, threadId).getBoundingClientRect();
}

beforeAll(() => {
  defineThreads();
});

afterEach(() => {
  document.body.replaceChildren();
  renamed = [];
});

describe("children in a rail", () => {
  it("steps each level in at the start and keeps the end edge", async () => {
    const { list } = await mount(FAMILY, 260);
    const parent = box(list, "p");
    expect(parent.width).toBe(260);
    expect(box(list, "c").left).toBe(parent.left + 14);
    expect(box(list, "g").left).toBe(parent.left + 28);
    expect(box(list, "o").left).toBe(parent.left);
    for (const id of ["c", "g", "o"]) {
      expect(box(list, id).right).toBe(parent.right);
    }
    expect(box(list, "c").top).toBe(parent.bottom + 2);
    expect(box(list, "g").top).toBe(box(list, "c").bottom + 2);
    expect(box(list, "o").top).toBe(box(list, "g").bottom + 2);
  });

  it("steps in from the right in a right-to-left page", async () => {
    const { list } = await mount(FAMILY, 260, { dir: "rtl" });
    const parent = box(list, "p");
    expect(box(list, "c").right).toBe(parent.right - 14);
    expect(box(list, "g").right).toBe(parent.right - 28);
    expect(box(list, "g").left).toBe(parent.left);
  });

  it("keeps a grandchild's controls inside its row in a narrow rail", async () => {
    const { list } = await mount(FAMILY, 200);
    part(list, "g", ".row-main").focus();
    const row = box(list, "g");
    for (const control of [".row-main", ".rename", ".delete"]) {
      const inner = part(list, "g", control).getBoundingClientRect();
      expect(inner.width).toBeGreaterThan(20);
      expect(inner.left).toBeGreaterThanOrEqual(row.left);
      expect(inner.right).toBeLessThanOrEqual(row.right);
    }
    // The parents' own controls stay at rest: a child is beside their rows, not in them.
    expect(part(list, "c", ".delete").offsetWidth).toBe(0);
    expect(part(list, "p", ".delete").offsetWidth).toBe(0);
  });
});

describe("children in a bar", () => {
  it("keeps one line, each child after its parent with a dashed edge", async () => {
    const { list } = await mount(FAMILY, 320, { variant: "pills" });
    const order = ["p", "c", "g", "o"].map((id) => box(list, id));
    for (const [index, pill] of order.entries()) {
      expect(pill.top).toBe(order[0]?.top);
      expect(pill.height).toBe(order[0]?.height);
      if (index > 0) {
        expect(pill.left).toBeCloseTo((order[index - 1] as DOMRect).right + 6, 1);
      }
    }
    const edge = (id: string): string => getComputedStyle(part(list, id)).borderTopStyle;
    expect(["p", "c", "g", "o"].map(edge)).toEqual(["solid", "dashed", "dashed", "solid"]);
    const strip = (list.shadowRoot as ShadowRoot).querySelector(".list") as HTMLElement;
    expect(strip.scrollWidth).toBeGreaterThan(strip.clientWidth);
    expect(strip.getBoundingClientRect().width).toBe(320);
  });

  it("runs from the right in a right-to-left page", async () => {
    const { list } = await mount(FAMILY, 320, { variant: "pills", dir: "rtl" });
    expect(box(list, "c").right).toBeCloseTo(box(list, "p").left - 6, 1);
    expect(box(list, "o").right).toBeCloseTo(box(list, "g").left - 6, 1);
  });
});

describe("arrow keys along a bar", () => {
  it.each([
    ["ltr", "{ArrowRight}", "{ArrowLeft}"],
    ["rtl", "{ArrowLeft}", "{ArrowRight}"],
  ] as const)("reach a child's pill the way it lies in %s", async (dir, onward, back) => {
    const { list } = await mount(FAMILY, 320, { variant: "pills", dir });
    const strip = (list.shadowRoot as ShadowRoot).querySelector(".list") as HTMLElement;
    const focused = (): Element | null => (list.shadowRoot as ShadowRoot).activeElement;
    part(list, "p", ".row-main").focus();
    await userEvent.keyboard(onward);
    expect(focused()).toBe(part(list, "c", ".row-main"));
    await userEvent.keyboard(onward);
    expect(focused()).toBe(part(list, "g", ".row-main"));
    // Focus brings the pill into the strip's view.
    const pill = box(list, "g");
    const view = strip.getBoundingClientRect();
    expect(pill.left).toBeLessThan(view.right);
    expect(pill.right).toBeGreaterThan(view.left);
    await userEvent.keyboard(back);
    expect(focused()).toBe(part(list, "c", ".row-main"));
  });
});

describe("arrow keys down a rail", () => {
  it("keep up as up and down as down in a right-to-left page", async () => {
    const { list } = await mount(FAMILY, 260, { dir: "rtl" });
    const focused = (): Element | null => (list.shadowRoot as ShadowRoot).activeElement;
    part(list, "p", ".row-main").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(focused()).toBe(part(list, "c", ".row-main"));
    await userEvent.keyboard("{ArrowDown}");
    expect(focused()).toBe(part(list, "g", ".row-main"));
    await userEvent.keyboard("{ArrowUp}");
    expect(focused()).toBe(part(list, "c", ".row-main"));
  });
});

describe("a row that moves into a group", () => {
  it("keeps an open rename, its focus and its text, and renames nothing", async () => {
    const apart = [thread("c", "p"), thread("o")];
    const { list, push } = await mount(apart, 260);
    part(list, "c", ".rename").click();
    const field = part(list, "c", ".rename-input") as HTMLInputElement;
    field.value = "Half typed";
    field.dispatchEvent(new Event("input"));

    push([...apart, thread("p")]);
    const moved = part(list, "c", ".rename-input") as HTMLInputElement;
    expect(box(list, "c").left).toBe(box(list, "p").left + 14);
    expect((list.shadowRoot as ShadowRoot).activeElement).toBe(moved);
    expect(moved.value).toBe("Half typed");

    push(apart);
    expect(box(list, "c").left).toBe(box(list, "o").left);
    expect((part(list, "c", ".rename-input") as HTMLInputElement).value).toBe("Half typed");
    expect(renamed).toEqual([]);
  });
});
