import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, THREADS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ThreadMeta } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { AgUiThreads } from "../../src/threads/ag_ui_threads.js";
import { defineThreads } from "../../src/threads/define_threads.js";
import type { ThreadsChat } from "../../src/threads/types.js";
import { CheckpointMenu } from "../../src/ui/history/checkpoint_menu.js";
import { ThreadDrawer } from "../../src/ui/history/thread_drawer.js";
import { inkContrast } from "../helpers/ink_contrast.js";

const again = async (): Promise<void> => {};
const ROW: ThreadMeta = { threadId: "t1", title: "Flights", updatedAt: Date.now(), preview: "" };

/** The sheet of a chat this wide, with `panel` in place of its own. */
function put(panel: HTMLElement, width: string, theme: string): ShadowRoot {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("theme", theme);
  el.style.width = width;
  el.style.height = "500px";
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  root.querySelector(`.${panel.className}`)?.replaceWith(panel);
  return root;
}

const find = (root: ShadowRoot, part: string): HTMLElement =>
  root.querySelector(`[part~="${part}"]`) as HTMLElement;

describe("what a list says beside its rows (real browser)", () => {
  let drawer: ThreadDrawer;
  let menu: CheckpointMenu;

  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    sessionStorage.clear();
    const ignore = (): void => {};
    drawer = new ThreadDrawer({
      onSelect: ignore,
      onNew: ignore,
      onRename: ignore,
      onDelete: ignore,
    });
    menu = new CheckpointMenu(ignore);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each(["260px", "470px"])("keeps the drawer's failure inside the panel at %s", (width) => {
    const root = put(drawer.element, width, "light");
    drawer.open();
    drawer.setThreads([ROW], "", again);
    const panel = find(root, "drawer-panel");
    const button = find(root, "load-failure-retry").getBoundingClientRect();
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    expect(button.height).toBeGreaterThan(0);
    expect(find(root, "load-failure").getBoundingClientRect().bottom).toBeLessThanOrEqual(
      find(root, "drawer-list").getBoundingClientRect().top,
    );
  });

  it("takes no room in either panel while it says nothing", () => {
    const root = put(drawer.element, "470px", "light");
    drawer.setThreads([ROW], "");
    expect(find(root, "list-notice").offsetHeight).toBe(0);

    const other = put(menu.element, "470px", "light");
    menu.setRuns([]);
    menu.open();
    const title = find(other, "checkpoints-header").getBoundingClientRect();
    const list = find(other, "checkpoints-list").getBoundingClientRect();
    const gap = Number.parseFloat(getComputedStyle(menu.element).rowGap);
    // The panel opens at a scale, so the distance is compared in layout pixels.
    const scale = title.height / find(other, "checkpoints-header").offsetHeight;
    expect((list.top - title.bottom) / scale).toBeCloseTo(gap, 0);
  });

  it("keeps the checkpoints' failure inside the panel", () => {
    const root = put(menu.element, "260px", "light");
    menu.open();
    menu.setFailed(again);
    expect(menu.element.scrollWidth).toBeLessThanOrEqual(menu.element.clientWidth);
    expect(find(root, "load-failure-retry").offsetHeight).toBeGreaterThan(0);
  });

  it.each(["light", "dark"])("draws a refusal legibly in a %s panel, in its width", (theme) => {
    const root = put(drawer.element, "260px", theme);
    drawer.open();
    drawer.setThreads([ROW], "");
    drawer.setRefused("t1", "delete", "x".repeat(200));
    const line = find(root, "drawer-row-refused");
    expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
    expect(inkContrast(line)).toBeGreaterThanOrEqual(4.5);
  });
});

/** An `<ag-ui-threads>` this wide, over a store whose list fails once `down` is set. */
async function rail(width: string, attributes: Record<string, string> = {}) {
  const rows = ["Flights to Lisbon", "Hotels", "Visa"].map((title, at) => ({
    ...ROW,
    threadId: `t${at + 1}`,
    title,
  }));
  const store = {
    down: false,
    listThreads: async () => rows,
    listFailed: () => store.down,
    changeRefused: async () => ({ reason: "a run of it still works" }),
  };
  const chat = Object.assign(document.createElement("div"), {
    threadId: "t1",
    conversationStore: store,
    deleteThread: () => {},
    switchThread: async () => {},
  }) as unknown as ThreadsChat;
  const list = document.createElement(THREADS_TAG) as AgUiThreads;
  for (const [name, value] of Object.entries(attributes)) {
    list.setAttribute(name, value);
  }
  list.style.width = width;
  list.chat = chat;
  document.body.append(chat, list);
  await list.refresh();
  return { list, store, root: list.shadowRoot as ShadowRoot };
}

const PILLS = { variant: "pills" };
const inside = (inner: DOMRect, outer: DOMRect): boolean =>
  inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;

describe("what <ag-ui-threads> says beside its rows (real browser)", () => {
  beforeAll(() => {
    defineThreads();
  });

  afterEach(() => {
    document.body.replaceChildren();
    document.documentElement.removeAttribute("style");
  });

  it.each(["180px", "320px"])(
    "keeps its failure in its width and over the rows at %s",
    async (width) => {
      const { list, store, root } = await rail(width);
      store.down = true;
      await list.refresh();
      const box = list.getBoundingClientRect();
      const notice = find(root, "list-notice");
      expect(inside(find(root, "load-failure-retry").getBoundingClientRect(), box)).toBe(true);
      expect(notice.scrollWidth).toBeLessThanOrEqual(notice.clientWidth);
      expect(notice.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        find(root, "list").getBoundingClientRect().top,
      );
    },
  );

  it.each([
    ["ltr", "260px"],
    ["rtl", "260px"],
    ["ltr", "700px"],
  ])("keeps a strip of pills on its one line, %s at %s", async (direction, width) => {
    const { list, store, root } = await rail(width, { ...PILLS, dir: direction });
    const words = (): HTMLElement => find(root, "load-failure-text");
    expect(find(root, "list-notice").offsetWidth).toBe(0);
    store.down = true;
    await list.refresh();
    const retry = find(root, "load-failure-retry").getBoundingClientRect();
    const strip = find(root, "list").getBoundingClientRect();
    expect(inside(retry, list.getBoundingClientRect())).toBe(true);
    // The button stands before the strip, and leaves it room for a pill to be reached.
    expect(direction === "rtl" ? strip.right <= retry.left : retry.right <= strip.left).toBe(true);
    expect(strip.width).toBeGreaterThanOrEqual(90);
    const line = Number.parseFloat(getComputedStyle(words()).lineHeight);
    expect(words().offsetHeight).toBeLessThan(line * 2);
    expect(words().offsetWidth).toBeGreaterThan(55);
    expect(find(root, "list-notice").offsetHeight).toBeLessThanOrEqual(
      find(root, "row").offsetHeight,
    );
  });

  it.each(["ltr", "rtl"])(
    "draws a refused change after its pill, on the same line: %s",
    async (dir) => {
      const { root } = await rail("260px", { ...PILLS, dir });
      const height = find(root, "list").clientHeight;
      root.querySelector<HTMLElement>(".delete")?.click();
      root.querySelector<HTMLElement>(".yes")?.click();
      await new Promise((done) => setTimeout(done));
      const line = find(root, "row-refused").getBoundingClientRect();
      const pill = find(root, "row").getBoundingClientRect();
      const strip = find(root, "list").getBoundingClientRect();
      const middle = (box: DOMRect): number => box.top + box.height / 2;
      expect(Math.abs(middle(line) - middle(pill))).toBeLessThan(1);
      // Longer than the strip, so it is brought to where its first words are read.
      if (dir === "rtl") {
        expect(line.right).toBeLessThanOrEqual(pill.left);
        expect(line.right).toBeCloseTo(strip.right, 0);
      } else {
        expect(line.left).toBeGreaterThanOrEqual(pill.right);
        expect(line.left).toBeCloseTo(strip.left, 0);
      }
      expect(find(root, "list").clientHeight).toBe(height);
    },
  );

  it("gives the focus to the first conversation once Try again has read them", async () => {
    const { list, store, root } = await rail("260px");
    store.down = true;
    await list.refresh();
    const retry = find(root, "load-failure-retry");
    retry.focus();
    store.down = false;
    retry.click();
    await vi.waitFor(() => expect(root.querySelector(".load-failure")).toBeNull());
    expect(root.activeElement).toBe(root.querySelector(".row-main"));
  });

  it.each([
    ["a rail", {}, "empty"],
    ["a strip of pills", PILLS, "list-notice"],
  ])("keeps the focus in %s once Try again has read that there are none", async (_, as, holds) => {
    const { list, store, root } = await rail("260px", as);
    store.down = true;
    store.listThreads = async () => [];
    await list.refresh();
    const retry = find(root, "load-failure-retry");
    retry.focus();
    store.down = false;
    retry.click();
    await vi.waitFor(() => expect(root.querySelector(".load-failure")).toBeNull());
    expect(list.hasAttribute("data-empty")).toBe(true);
    expect(root.activeElement).toBe(find(root, holds));
  });

  it("reads a refusal out once where the drawer is open beside it, and shows it in both", async () => {
    defineChat();
    sessionStorage.clear();
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return Response.json({ error: "a child still runs" }, { status: 409 });
      }
      const threads = [{ thread_id: "t1", title: "Flights", updated_at: null, preview: "" }];
      return url === "/threads/" ? Response.json({ threads }) : new Response("", { status: 404 });
    });
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("endpoint", "/agent/");
    chat.setAttribute("data-threads-url", "/threads/");
    chat.setAttribute("placement", "embedded");
    chat.style.height = "500px";
    const list = document.createElement(THREADS_TAG) as AgUiThreads;
    list.chat = chat;
    document.body.append(chat, list);
    chat.openThreads();
    const drawn = chat.shadowRoot as ShadowRoot;
    const listed = list.shadowRoot as ShadowRoot;
    await vi.waitFor(() => {
      expect(find(listed, "row")).not.toBeNull();
      expect(find(drawn, "drawer-row")).not.toBeNull();
    });
    find(listed, "delete").click();
    listed.querySelector<HTMLElement>(".yes")?.click();
    await vi.waitFor(() => {
      expect(find(listed, "row-refused")).not.toBeNull();
      expect(find(drawn, "drawer-row-refused")).not.toBeNull();
    });
    vi.unstubAllGlobals();
    const lines = [find(listed, "row-refused"), find(drawn, "drawer-row-refused")];
    expect(lines.map((line) => line.checkVisibility())).toEqual([true, true]);
    expect(lines.map((line) => line.getAttribute("role"))).toEqual(["alert", null]);
  });

  it("is not laid out while it is hidden, as pills too", async () => {
    const { list, store } = await rail("260px", PILLS);
    store.down = true;
    await list.refresh();
    list.hidden = true;
    expect(getComputedStyle(list).display).toBe("none");
  });

  it.each(["light", "dark"])("is legible on a %s page", async (scheme) => {
    document.documentElement.style.colorScheme = scheme;
    document.documentElement.style.background = "Canvas";
    const { list, store, root } = await rail("260px");
    root.querySelector<HTMLElement>(".delete")?.click();
    root.querySelector<HTMLElement>(".yes")?.click();
    await new Promise((done) => setTimeout(done));
    store.down = true;
    await list.refresh();
    for (const part of ["row-refused", "load-failure-text", "load-failure-retry"]) {
      expect(inkContrast(find(root, part)), part).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("gives up a rename under way with the person whose row it was", async () => {
    defineChat();
    sessionStorage.clear();
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("endpoint", "/agent/");
    chat.setAttribute("placement", "embedded");
    chat.setAttribute("user-key", "ann");
    document.body.append(chat);
    chat.conversationStore.saveMessages("t1", [{ id: "u1", role: "user", content: "Flights" }]);
    chat.openThreads();
    await new Promise((done) => setTimeout(done));
    const root = chat.shadowRoot as ShadowRoot;
    find(root, "drawer-row-rename").click();
    const field = find(root, "drawer-rename-input") as HTMLInputElement;
    field.value = "Private";
    expect(root.activeElement).toBe(field);
    const renamed = vi.spyOn(chat, "renameThread");
    chat.userKey = "bob";
    await new Promise((done) => setTimeout(done));
    expect(root.querySelector(".drawer-rename-input")).toBeNull();
    expect(renamed).not.toHaveBeenCalled();
  });
});
