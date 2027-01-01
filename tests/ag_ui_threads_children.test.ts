/**
 * Child sessions in `<ag-ui-threads>`: each drawn in a group under its
 * parent's row, regrouped from scratch with every list the store hands over.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ICON_DELETE, ICON_RENAME, THREADS_CHANGE_EVENT, THREADS_TAG } from "../src/constants.js";
import type { AgUiThreads } from "../src/threads/ag_ui_threads.js";
import { defineThreads } from "../src/threads/define_threads.js";
import type { ThreadRow, ThreadsChat } from "../src/threads/types.js";

defineThreads();

/** An icon's markup as a document writes it out. */
const [RENAME, DELETE] = [ICON_RENAME, ICON_DELETE].map((icon) => {
  const holder = document.createElement("span");
  holder.innerHTML = icon;
  return holder.innerHTML;
});

/** What two rows without children drew before the list nested any, one of them on screen. */
const LIST_MARKUP = [
  '<div class="list-notice" part="list-notice" role="status"></div>',
  '<ul class="list" part="list" aria-label="Conversations">',
  '<li class="row" part="row" data-thread-id="t1" data-status="waiting">',
  '<button type="button" class="row-main" part="row-button" data-detail="">',
  '<span class="head"><span class="title">One</span>',
  '<span class="mark" part="mark mark-waiting">Waiting</span>',
  '<span class="unread" part="row-unread">Unread</span></span>',
  '<span class="sub"><span class="time" part="row-time">just now</span>',
  '<span class="preview" part="row-preview">bold</span></span></button>',
  `<button type="button" class="rename" part="rename" aria-label="Rename One">${RENAME}</button>`,
  `<button type="button" class="delete" part="delete" aria-label="Delete One">${DELETE}</button></li>`,
  '<li class="row" part="row row-active" data-thread-id="t2" data-active="">',
  '<button type="button" class="row-main" part="row-button" aria-current="true" data-detail="">',
  '<span class="head"><span class="title">New conversation</span></span>',
  '<span class="sub"><span class="time" part="row-time">just now</span></span></button>',
  `<button type="button" class="rename" part="rename" aria-label="Rename New conversation">${RENAME}</button>`,
  `<button type="button" class="delete" part="delete" aria-label="Delete New conversation">${DELETE}</button></li>`,
  '</ul><p class="empty" part="empty" hidden=""><slot name="empty">No conversations yet</slot></p>',
].join("");

const PILLS_MARKUP = [
  '<div class="list-notice" part="list-notice" role="status"></div>',
  '<ul class="list" part="list" aria-label="Conversations">',
  '<li class="row" part="row" data-thread-id="t1" data-status="waiting">',
  '<button type="button" class="row-main" part="row-button">',
  '<span class="title">One</span>',
  '<span class="mark" part="mark mark-waiting">Waiting</span></button>',
  `<button type="button" class="rename" part="rename" aria-label="Rename One">${RENAME}</button>`,
  `<button type="button" class="delete" part="delete" aria-label="Delete One">${DELETE}</button></li>`,
  '<li class="row" part="row row-active" data-thread-id="t2" data-active="">',
  '<button type="button" class="row-main" part="row-button" aria-current="true">',
  '<span class="title">New conversation</span></button>',
  `<button type="button" class="rename" part="rename" aria-label="Rename New conversation">${RENAME}</button>`,
  `<button type="button" class="delete" part="delete" aria-label="Delete New conversation">${DELETE}</button></li>`,
  '</ul><p class="empty" part="empty" hidden=""><slot name="empty">No conversations yet</slot></p>',
].join("");

function thread(id: string, parent?: string, extra: Partial<ThreadRow> = {}): ThreadRow {
  const row: ThreadRow = { threadId: id, title: id, preview: "", updatedAt: Date.now(), ...extra };
  return parent === undefined ? row : { ...row, parent: { threadId: parent, scope: null } };
}

interface Mounted {
  readonly list: AgUiThreads;
  readonly renamed: [string, string][];
  /** Hand the list new rows as the chat's watch does. */
  readonly push: (rows: readonly ThreadRow[]) => void;
}

/** A list over a host's own chat object, whose store holds `rows`. */
async function mount(
  rows: readonly ThreadRow[],
  attributes: Readonly<Record<string, string>> = {},
  activeId = "active",
): Promise<Mounted> {
  let listed = rows;
  const renamed: [string, string][] = [];
  const chat = Object.assign(document.createElement("div"), {
    threadId: activeId,
    conversationStore: { listThreads: () => Promise.resolve([...listed]) },
    switchThread: () => Promise.resolve(),
    deleteThread: (id: string) => {
      listed = listed.filter((row) => row.threadId !== id);
    },
    renameThread: (id: string, title: string) => {
      renamed.push([id, title]);
    },
  }) as unknown as ThreadsChat;
  const list = document.createElement(THREADS_TAG) as AgUiThreads;
  for (const [name, value] of Object.entries(attributes)) {
    list.setAttribute(name, value);
  }
  document.body.append(chat, list);
  list.chat = chat;
  await list.refresh();
  const push = (next: readonly ThreadRow[]): void => {
    listed = next;
    chat.dispatchEvent(new CustomEvent(THREADS_CHANGE_EVENT, { detail: { threads: next } }));
  };
  return { list, renamed, push };
}

function shadow(list: AgUiThreads): ShadowRoot {
  return list.shadowRoot as ShadowRoot;
}

/** The rows top to bottom by thread id, two spaces in per group they sit in. */
function outline(list: AgUiThreads): string[] {
  return [...shadow(list).querySelectorAll<HTMLElement>(".row")].map((row) => {
    let depth = 0;
    for (let up = row.parentElement; up !== null; up = up.parentElement) {
      depth += up.getAttribute("part") === "children" ? 1 : 0;
    }
    return `${"  ".repeat(depth)}${row.dataset["threadId"]}`;
  });
}

function control(list: AgUiThreads, threadId: string, name: string): HTMLElement {
  const found = shadow(list).querySelector<HTMLElement>(
    `.row[data-thread-id="${threadId}"] .${name}`,
  );
  if (found === null) {
    throw new Error(`no ${name} on ${threadId}`);
  }
  return found;
}

function focusedRow(list: AgUiThreads): string | undefined {
  return shadow(list).activeElement?.closest<HTMLElement>(".row")?.dataset["threadId"];
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("children in the list", () => {
  it.each(["list", "pills"])("draws a child under its parent in %s", async (variant) => {
    const { list } = await mount(
      [thread("child", "parent"), thread("other"), thread("parent")],
      { variant },
      "child",
    );
    expect(outline(list)).toEqual(["other", "parent", "  child"]);
    expect(list.threads.map((row) => row.threadId)).toEqual(["child", "other", "parent"]);

    const child = control(list, "child", "row-main").closest(".row") as HTMLElement;
    expect(child.getAttribute("part")).toBe("row row-active row-child");
    const parent = control(list, "parent", "row-main").closest(".row") as HTMLElement;
    expect(parent.getAttribute("part")).toBe("row");
    expect(parent.contains(child)).toBe(false);
  });

  it("puts the group in the list as a list named after the parent", async () => {
    const { list } = await mount([thread("p", undefined, { title: "" }), thread("c", "p")]);
    const top = shadow(list).querySelector(".list") as HTMLElement;
    expect([...top.children].map((item) => item.localName)).toEqual(["li", "li"]);
    const group = shadow(list).querySelector('[part="children"]') as HTMLElement;
    expect(group).not.toBeNull();
    expect(group.localName).toBe("ul");
    expect(group.getAttribute("aria-label")).toBe("New conversation");
    expect(group.parentElement?.parentElement).toBe(top);
    expect([...group.children].map((item) => item.localName)).toEqual(["li"]);
  });

  it("nests a grandchild twice, and draws an orphan and a cycle once each", async () => {
    const { list } = await mount([
      thread("g", "c"),
      thread("c", "p"),
      thread("p"),
      thread("orphan", "gone"),
      thread("a", "b"),
      thread("b", "a"),
    ]);
    expect(outline(list)).toEqual(["p", "  c", "    g", "orphan", "a", "  b"]);
  });

  it("hands every row to renderRow, nested ones too", async () => {
    const { list } = await mount([thread("c", "p"), thread("p"), thread("o")]);
    const seen: string[] = [];
    list.renderRow = (row) => {
      seen.push(row.threadId);
      return document.createTextNode(`<${row.threadId}>`);
    };
    expect(seen.sort()).toEqual(["c", "o", "p"]);
    expect(control(list, "c", "row-main").textContent).toBe("<c>");
    expect(outline(list)).toEqual(["p", "  c", "o"]);
  });
});

describe("arrow keys", () => {
  const FAMILY = [
    thread("c1", "p"),
    thread("g", "c1"),
    thread("c2", "p"),
    thread("p"),
    thread("o"),
  ];

  /** Press `key` on the focused control; whether the list took it from the page. */
  function press(list: AgUiThreads, key: string, init: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    shadow(list).activeElement?.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it("walks every row as drawn, into the groups and out of them", async () => {
    const { list } = await mount(FAMILY);
    control(list, "p", "row-main").focus();
    const down: (string | undefined)[] = [];
    while (press(list, "ArrowDown")) {
      down.push(focusedRow(list));
    }
    expect(down).toEqual(["c1", "g", "c2", "o"]);
    const up: (string | undefined)[] = [];
    while (press(list, "ArrowUp")) {
      up.push(focusedRow(list));
    }
    expect(up).toEqual(["c2", "g", "c1", "p"]);
    expect(shadow(list).activeElement).toBe(control(list, "p", "row-main"));
  });

  it("walks along the pills, and leaves the other axis to the page in each variant", async () => {
    const { list } = await mount(FAMILY, { variant: "pills" });
    control(list, "p", "row-main").focus();
    expect(press(list, "ArrowDown")).toBe(false);
    expect(press(list, "ArrowRight")).toBe(true);
    expect(focusedRow(list)).toBe("c1");
    expect(press(list, "ArrowLeft")).toBe(true);
    expect(focusedRow(list)).toBe("p");
    list.variant = "list";
    expect(press(list, "ArrowRight")).toBe(false);
    expect(focusedRow(list)).toBe("p");
  });

  it("passes a row whose button is swapped for a confirm", async () => {
    const { list } = await mount(FAMILY);
    control(list, "c1", "delete").click();
    control(list, "p", "row-main").focus();
    expect(press(list, "ArrowDown")).toBe(true);
    expect(focusedRow(list)).toBe("g");
  });

  it.each(["altKey", "ctrlKey", "metaKey", "shiftKey"])(
    "leaves %s with an arrow alone",
    async (modifier) => {
      const { list } = await mount(FAMILY);
      control(list, "p", "row-main").focus();
      expect(press(list, "ArrowDown", { [modifier]: true })).toBe(false);
      expect(focusedRow(list)).toBe("p");
    },
  );

  it("leaves the arrows to a rename field and to the row's other buttons", async () => {
    const { list } = await mount(FAMILY, { "data-rename": "" });
    control(list, "p", "delete").focus();
    expect(press(list, "ArrowDown")).toBe(false);
    control(list, "p", "rename").click();
    expect(press(list, "ArrowDown")).toBe(false);
    expect(shadow(list).activeElement).toBe(control(list, "p", "rename-input"));
  });
});

describe("a list without children", () => {
  const ROWS = [
    thread("t1", undefined, { title: "One", status: "waiting", preview: "**bold**", unread: true }),
    thread("t2", undefined, { title: "" }),
  ];

  it.each([
    ["list", LIST_MARKUP],
    ["pills", PILLS_MARKUP],
  ])("keeps its markup in %s", async (variant, markup) => {
    const { list } = await mount(ROWS, { variant, "data-row-detail": "", "data-rename": "" }, "t2");
    expect(shadow(list).innerHTML).toBe(markup);
  });
});

describe("a list that changes its grouping", () => {
  it("nests a child when its parent arrives later, and lets it go when the parent leaves", async () => {
    const { list, push } = await mount([thread("c", "p"), thread("o")]);
    expect(outline(list)).toEqual(["c", "o"]);
    push([thread("c", "p"), thread("o"), thread("p")]);
    expect(outline(list)).toEqual(["o", "p", "  c"]);
    push([thread("c", "p"), thread("o")]);
    expect(outline(list)).toEqual(["c", "o"]);
  });

  it("keeps focus on the row as it moves into a group and out of it", async () => {
    const { list, push } = await mount([thread("c", "p"), thread("o")]);
    control(list, "c", "delete").focus();
    push([thread("c", "p"), thread("o"), thread("p")]);
    expect(outline(list)).toEqual(["o", "p", "  c"]);
    expect(shadow(list).activeElement).toBe(control(list, "c", "delete"));
    push([thread("c", "p"), thread("o")]);
    expect(shadow(list).activeElement).toBe(control(list, "c", "delete"));
  });

  it("keeps a rename open, with its text, as the row moves into a group", async () => {
    const { list, renamed, push } = await mount([thread("c", "p"), thread("o")], {
      "data-rename": "",
    });
    control(list, "c", "rename").click();
    const field = control(list, "c", "rename-input") as HTMLInputElement;
    field.value = "Half typed";
    field.dispatchEvent(new Event("input"));
    push([thread("c", "p"), thread("o"), thread("p")]);

    expect(outline(list)).toEqual(["o", "p", "  c"]);
    const moved = control(list, "c", "rename-input") as HTMLInputElement;
    expect(moved.value).toBe("Half typed");
    expect(shadow(list).activeElement).toBe(moved);
    expect(renamed).toEqual([]);
    moved.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(renamed).toEqual([["c", "Half typed"]]);
    expect(focusedRow(list)).toBe("c");
  });

  it("stands the children of a deleted parent at the top level", async () => {
    const { list } = await mount([thread("p"), thread("c", "p"), thread("o")]);
    control(list, "p", "delete").click();
    control(list, "p", "yes").click();
    expect(outline(list)).toEqual(["c", "o"]);
    await list.refresh();
    expect(outline(list)).toEqual(["c", "o"]);
  });
});
