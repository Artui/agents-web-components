import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, THREADS_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import {
  SessionStorageStore,
  type ThreadMeta,
  type ThreadRefusal,
} from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import type { AgUiThreads } from "../src/threads/ag_ui_threads.js";
import { defineThreads } from "../src/threads/define_threads.js";
import { ThreadDrawer } from "../src/ui/history/thread_drawer.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

const ROWS: readonly ThreadMeta[] = ["Flights", "Hotels"].map((title, at) => ({
  threadId: `t${at + 1}`,
  title,
  updatedAt: Date.now(),
  preview: "",
}));
const again = async (): Promise<void> => {};

describe("the drawer's three states", () => {
  let drawer: ThreadDrawer;
  const find = (part: string): HTMLElement | null =>
    drawer.element.querySelector<HTMLElement>(`[part~="${part}"]`);
  const press = (part: string): void => find(part)?.click();
  const rows = (): (string | null | undefined)[] =>
    [...drawer.element.querySelectorAll(".drawer-row-title")].map((title) => title.textContent);

  beforeEach(() => {
    vi.useFakeTimers();
    drawer = new ThreadDrawer({
      onSelect: vi.fn(),
      onNew: vi.fn(),
      onRename: vi.fn(),
      onDelete: vi.fn(),
    });
    document.body.append(drawer.element);
    drawer.open();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("says that it loads once that takes a moment, and never that there are none", () => {
    drawer.setThreads([], "");
    drawer.setLoading();
    expect(find("drawer-empty")).toBeNull();
    vi.advanceTimersByTime(300);
    expect(find("list-notice")?.textContent).toBe("Loading conversations...");
    drawer.setThreads([], "");
    expect(find("list-notice")?.textContent).toBe("");
    expect(find("drawer-empty")?.textContent).toBe("No conversations yet.");
  });

  it("keeps its rows through a refresh, and says nothing over them", () => {
    drawer.setThreads(ROWS, "");
    drawer.setLoading();
    vi.advanceTimersByTime(1000);
    expect(rows()).toEqual(["Flights", "Hotels"]);
    expect(find("list-notice")?.textContent).toBe("");
  });

  it("says that it could not load, in place of the empty text", () => {
    drawer.setThreads([], "", again);
    expect(find("load-failure-text")?.textContent).toBe("Conversations could not be loaded.");
    expect(find("drawer-empty")).toBeNull();
    drawer.setLoading();
    expect(find("load-failure-text")).not.toBeNull();
    expect(find("drawer-empty")).toBeNull();
  });

  it("says over the rows it still has that they may be out of date, in the strings it is given", () => {
    drawer.setThreads(ROWS, "", again);
    expect(find("load-failure-text")?.textContent).toBe(DEFAULT_UI_STRINGS.threadsOutdated);
    expect(rows()).toEqual(["Flights", "Hotels"]);
    drawer.setStrings({ ...DEFAULT_UI_STRINGS, threadsOutdated: "Veraltet." });
    expect(find("load-failure-text")?.textContent).toBe("Veraltet.");
  });

  it("asks again on a press, and gives the focus to New chat once the list is there", async () => {
    const asked = vi.fn(async () => drawer.setThreads(ROWS, ""));
    drawer.setThreads([], "", asked);
    find("load-failure-retry")?.focus();
    press("load-failure-retry");
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(find("load-failure")).toBeNull();
    expect(document.activeElement).toBe(find("drawer-new"));
  });

  it("still says that a filter matches nothing over a list that could not be refreshed", () => {
    drawer.setSearchMode("always");
    drawer.setThreads(ROWS, "", again);
    const filter = find("drawer-filter") as HTMLInputElement;
    filter.value = "zzz";
    filter.dispatchEvent(new Event("input"));
    expect(find("drawer-empty")?.textContent).toBe(DEFAULT_UI_STRINGS.noMatches);
  });

  it.each([
    ["rename", null, "This conversation could not be renamed."],
    ["rename", "too long", "This conversation could not be renamed: too long"],
    ["delete", null, "This conversation could not be deleted."],
    ["delete", "a child runs", "This conversation could not be deleted: a child runs"],
  ] as const)("says under its row that a %s was refused (%s)", (change, reason, text) => {
    drawer.setThreads(ROWS, "");
    drawer.setRefused("t1", change, reason);
    const line = find("drawer-row-refused") as HTMLElement;
    expect(line.textContent).toBe(text);
    expect(line.getAttribute("role")).toBe("alert");
    expect(line.previousElementSibling?.textContent).toContain("Flights");
    // The refresh that puts the row back draws the list again.
    drawer.setThreads(ROWS, "");
    expect(find("drawer-row-refused")).toBe(line);
    // Read out once, not with each list that comes after.
    expect(line.hasAttribute("role")).toBe(false);
  });

  it("says it at the top when the row is not listed", () => {
    drawer.setThreads(ROWS, "");
    drawer.setRefused("gone", "delete", null);
    expect(find("drawer-list")?.firstElementChild).toBe(find("drawer-row-refused"));
  });

  it.each([
    ["the next rename", () => press("drawer-row-rename")],
    ["the next delete", () => press("drawer-row-delete")],
    ["a close", () => drawer.close()],
  ])("drops it at %s", (_what, act) => {
    drawer.setThreads(ROWS, "");
    drawer.setRefused("t1", "delete", null);
    act();
    expect(find("drawer-row-refused")).toBeNull();
    drawer.setThreads(ROWS, "");
    expect(find("drawer-row-refused")).toBeNull();
  });

  it("keeps a rename and a delete question open through a redraw, and ends each once", () => {
    const renamed = vi.fn();
    const deleted = vi.fn();
    const own = new ThreadDrawer({
      onSelect: vi.fn(),
      onNew: vi.fn(),
      onRename: renamed,
      onDelete: deleted,
    });
    drawer.element.replaceWith(own.element);
    drawer = own;
    drawer.open();
    drawer.setThreads(ROWS, "");
    press("drawer-row-delete");
    press("drawer-row-rename");
    const field = find("drawer-rename-input") as HTMLInputElement;
    field.value = "Hot";
    drawer.setThreads(ROWS, "");
    expect(rows()).toEqual([]);
    expect(find("drawer-rename-input")).toBe(field);

    press("drawer-confirm-yes");
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(deleted.mock.calls).toEqual([["t1"]]);
    expect(renamed.mock.calls).toEqual([["t2", "Hot"]]);
    drawer.setThreads(ROWS, "");
    expect(rows()).toEqual(["Flights", "Hotels"]);
  });

  it("drops what was open in a row with the row, and a delete question with a close too", () => {
    drawer.setThreads(ROWS, "");
    press("drawer-row-delete");
    press("drawer-row-rename");
    drawer.setThreads([], "");
    drawer.setThreads(ROWS, "");
    expect(rows()).toEqual(["Flights", "Hotels"]);

    press("drawer-row-delete");
    drawer.close();
    drawer.open();
    drawer.setThreads(ROWS, "");
    expect(rows()).toEqual(["Flights", "Hotels"]);
  });

  it("leaves a rename that a close does not blur open until it is left, and then sends it", () => {
    const onRename = vi.fn();
    drawer = new ThreadDrawer({ onSelect: vi.fn(), onNew: vi.fn(), onRename, onDelete: vi.fn() });
    document.body.append(drawer.element);
    // Shown without `open()`, so that the close has no focus to give back, which would blur the field.
    drawer.element.hidden = false;
    drawer.setThreads(ROWS, "");
    press("drawer-row-rename");
    const field = find("drawer-rename-input") as HTMLInputElement;
    field.value = "Trips";
    drawer.close();
    expect(onRename).not.toHaveBeenCalled();
    field.dispatchEvent(new FocusEvent("blur"));
    expect(onRename.mock.calls).toEqual([["t1", "Trips"]]);
  });

  it("holds one refusal at a time", () => {
    drawer.setThreads(ROWS, "");
    drawer.setRefused("t1", "delete", null);
    drawer.setRefused("t2", "rename", null);
    expect(drawer.element.querySelectorAll(".drawer-row-refused")).toHaveLength(1);
  });
});

type Reply = { readonly status: number; readonly body: unknown };

/** What answers the chat's list, run index, renames and deletes. Unless told otherwise it has two of each. */
class ListServer {
  rows = [
    { thread_id: "t1", title: "Flights", updated_at: "2026-12-14T12:00:00Z", preview: "" },
    { thread_id: "t2", title: "Hotels", updated_at: "2026-12-14T11:00:00Z", preview: "" },
  ];
  /** Answers every list in place of the rows, when set. */
  refuse: Reply | null = null;
  refuseWrites: Reply | null = null;
  /** Awaited by each list, to hold it open. */
  gate: Promise<void> = Promise.resolve();

  readonly fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const reply = ({ status, body }: Reply): Response => Response.json(body, { status });
    if (init?.method === "PATCH" || init?.method === "DELETE") {
      return reply(this.refuseWrites ?? { status: 200, body: {} });
    }
    const asked = this.rows;
    await this.gate;
    if (url !== "/threads/" && url !== "/agent/runs/") {
      return reply({ status: 404, body: {} });
    }
    const runs = asked.map((row) => ({
      run_id: `r-${row.thread_id}`,
      thread_id: row.thread_id,
      parent_run_id: null,
      started_at: null,
      continuable: true,
      preview: row.title,
    }));
    return reply(this.refuse ?? { status: 200, body: { threads: asked, runs } });
  };

  /** Keep the lists from answering until the function returned is called. */
  hold(): () => void {
    let release = (): void => {};
    this.gate = new Promise((resolve) => {
      release = resolve;
    });
    return release;
  }
}

const DOWN: Reply = { status: 500, body: { error: "down" } };

/** Each list: how it is read again, where it is, its rows, and the text that says it has none. */
const LISTS = {
  "the history drawer": {
    read: (chat: AgUiChat) => chat.openThreads(),
    root: (chat: AgUiChat) => chat.shadowRoot?.querySelector(".drawer") as HTMLElement,
    row: ".drawer-row-title",
    empty: ".drawer-empty",
    loading: "Loading conversations...",
    unavailable: "Conversations could not be loaded.",
  },
  "Continue a run": {
    read: (chat: AgUiChat) => chat.openCheckpoints(),
    root: (chat: AgUiChat) => chat.shadowRoot?.querySelector(".checkpoints") as HTMLElement,
    row: ".checkpoint-label",
    empty: ".checkpoints-empty",
    loading: "Loading runs...",
    unavailable: "The runs to continue could not be loaded.",
  },
  "<ag-ui-threads>": {
    read: () => void (document.querySelector(THREADS_TAG) as AgUiThreads).refresh(),
    root: () => document.querySelector(THREADS_TAG)?.shadowRoot as ShadowRoot,
    row: ".title",
    empty: ".empty:not([hidden])",
    loading: "Loading conversations...",
    unavailable: "Conversations could not be loaded.",
  },
} as const;

const DRAWER = LISTS["the history drawer"];
const RAIL = LISTS["<ag-ui-threads>"];

describe("the lists of a chat, through their elements", () => {
  let server: ListServer;
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

  /**
   * A chat, with an `<ag-ui-threads>` beside it only where `list` is that one: happy-dom throws on
   * reading the focus of one shadow root while another holds it.
   */
  async function mount(
    list: (typeof LISTS)[keyof typeof LISTS],
    attributes: Record<string, string> = {},
    chat = document.createElement(ELEMENT_TAG) as AgUiChat,
  ): Promise<AgUiChat> {
    const given = { endpoint: "/agent/", "data-threads-url": "/threads/", ...attributes };
    for (const [name, value] of Object.entries({ "data-runs-url": "/agent/runs/", ...given })) {
      if (value !== "") {
        chat.setAttribute(name, value);
      }
    }
    document.body.append(chat);
    if (list === RAIL) {
      const rail = document.createElement(THREADS_TAG) as AgUiThreads;
      rail.toggleAttribute("data-rename", true);
      rail.chat = chat;
      document.body.append(rail);
    }
    await tick();
    return chat;
  }

  /** What `list` shows now. */
  const look = (chat: AgUiChat, list: (typeof LISTS)[keyof typeof LISTS]) => {
    const root = list.root(chat);
    const notice = root.querySelector(".list-notice");
    return {
      rows: [...root.querySelectorAll(list.row)].map((row) => row.textContent),
      empty: root.querySelector(list.empty) !== null,
      says: notice?.querySelector("p, .load-failure-text")?.textContent ?? null,
      retry: root.querySelector<HTMLButtonElement>(".load-failure-retry"),
    };
  };

  beforeEach(() => {
    defineChat();
    defineThreads();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    sessionStorage.clear();
    server = new ListServer();
    vi.stubGlobal("fetch", server.fetch);
  });

  afterEach(() => {
    (document.activeElement?.shadowRoot?.activeElement as HTMLElement | null | undefined)?.blur();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe.each(Object.entries(LISTS))("%s", (_name, list) => {
    it("never says that it is empty while it is on its way", async () => {
      const release = server.hold();
      const chat = await mount(list);
      list.read(chat);
      await tick(299);
      expect(look(chat, list)).toMatchObject({ empty: false, rows: [], says: null });
      await tick(1);
      expect(look(chat, list)).toMatchObject({ empty: false, rows: [], says: list.loading });
      release();
      await tick();
      expect(look(chat, list)).toMatchObject({ rows: ["Flights", "Hotels"], says: null });
    });

    it("never says that it is empty when it could not be read, and reads it again on a press", async () => {
      server.refuse = DOWN;
      const chat = await mount(list);
      list.read(chat);
      await tick();
      expect(look(chat, list)).toMatchObject({ empty: false, rows: [], says: list.unavailable });

      look(chat, list).retry?.click();
      await tick();
      expect(look(chat, list)).toMatchObject({ empty: false, says: list.unavailable });

      server.refuse = null;
      look(chat, list).retry?.click();
      await tick();
      expect(look(chat, list)).toMatchObject({ rows: ["Flights", "Hotels"], says: null });
    });

    it("keeps its rows when a refresh fails, and says that they may be old", async () => {
      const chat = await mount(list);
      list.read(chat);
      await tick();
      server.refuse = DOWN;
      list.read(chat);
      await tick();
      expect(look(chat, list)).toMatchObject({
        empty: false,
        rows: ["Flights", "Hotels"],
        says: "May be out of date. The list could not be refreshed.",
      });
    });

    it("says that it is empty when it is", async () => {
      server.rows = [];
      const chat = await mount(list);
      list.read(chat);
      await tick();
      expect(look(chat, list)).toMatchObject({ empty: true, rows: [], says: null });
    });

    it("draws the last list asked for, whichever answers last", async () => {
      const chat = await mount(list);
      list.read(chat);
      await tick();
      const release = server.hold();
      server.refuse = null;
      list.read(chat);
      await tick();
      server.gate = Promise.resolve();
      server.rows = server.rows.slice(0, 1);
      list.read(chat);
      await tick();
      server.refuse = DOWN;
      release();
      await tick();
      expect(look(chat, list)).toMatchObject({ rows: ["Flights"], says: null });
    });
  });

  const STORED = [DRAWER, RAIL] as const;

  it.each(STORED)("draws a store of the tab as before: $row", async (list) => {
    const chat = await mount(list, { "data-threads-url": "", "data-runs-url": "" });
    list.read(chat);
    await tick();
    expect(look(chat, list)).toMatchObject({ empty: true, says: null });
    chat.conversationStore.saveMessages("t1", [{ id: "u1", role: "user", content: "Flights" }]);
    list.read(chat);
    await tick();
    expect(look(chat, list)).toMatchObject({ rows: ["Flights"], says: null });
  });

  it.each(STORED)("takes a store that rejects as a failed list: $row", async (list) => {
    const chat = await mount(list, { "data-threads-url": "" });
    const store = new SessionStorageStore("own");
    chat.conversationStore = store;
    const listThreads = vi.spyOn(store, "listThreads").mockRejectedValue(new Error("offline"));
    list.read(chat);
    await tick();
    expect(look(chat, list)).toMatchObject({ empty: false, says: list.unavailable });

    const row = { threadId: "t1", title: "Flights", updatedAt: 1, preview: "" };
    listThreads.mockResolvedValueOnce([row]);
    list.read(chat);
    await tick();
    expect(look(chat, list)).toMatchObject({ rows: ["Flights"], says: null });
    list.read(chat);
    await tick();
    expect(look(chat, list)).toMatchObject({
      rows: ["Flights"],
      says: "May be out of date. The list could not be refreshed.",
    });
  });

  it.each([DRAWER, LISTS["Continue a run"], RAIL])(
    "keeps the text of a list known to be empty through a refresh: $row",
    async (list) => {
      server.rows = [];
      const chat = await mount(list);
      list.read(chat);
      await tick();
      const release = server.hold();
      list.read(chat);
      await tick(1000);
      expect(look(chat, list)).toMatchObject({ empty: true, says: null });
      release();
    },
  );

  it.each([DRAWER, RAIL])(
    "reads again when the host gave another store meanwhile: $row",
    async (list) => {
      const chat = await mount(list);
      const release = server.hold();
      list.read(chat);
      await tick();
      const own = new SessionStorageStore("own");
      own.saveMessages("t9", [{ id: "u1", role: "user", content: "Trains" }]);
      chat.conversationStore = own;
      release();
      await tick();
      expect(look(chat, list).rows).toEqual(["Trains"]);
    },
  );

  /** Who keeps the list of a chat: the element, or the host, in a store that outlives the person. */
  const KEEPERS = {
    "the element's own store": async (list: (typeof LISTS)[keyof typeof LISTS]) =>
      mount(list, { "user-key": "ann" }),
    "a store of the host's": async (list: (typeof LISTS)[keyof typeof LISTS]) => {
      const chat = await mount(list, { "user-key": "ann", "data-threads-url": "" });
      chat.conversationStore = new RemoteConversationStore("/threads/");
      return chat;
    },
    "a store of the host's behind the element's": async (
      list: (typeof LISTS)[keyof typeof LISTS],
    ) => {
      const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
      chat.conversationStore = new (class extends SessionStorageStore {})("host");
      return mount(list, { "user-key": "ann" }, chat);
    },
  } as const;

  const HANDOVERS = Object.entries(LISTS).flatMap(([name, list]) =>
    Object.entries(KEEPERS).map(([keeper, open]) => [name, keeper, list, open] as const),
  );

  describe.each(HANDOVERS)("the next person at %s, over %s", (_name, _keeper, list, open) => {
    async function leave(): Promise<AgUiChat> {
      const chat = await open(list);
      list.read(chat);
      await tick();
      expect(look(chat, list).rows).toEqual(["Flights", "Hotels"]);
      return chat;
    }
    const NEXT = [
      { thread_id: "t7", title: "Taxes", updated_at: "2026-12-14T12:00:00Z", preview: "" },
    ];

    it("sees none of the last one's rows while theirs are on their way", async () => {
      const chat = await leave();
      const release = server.hold();
      server.rows = NEXT;
      chat.setAttribute("user-key", "bob");
      // Once the microtasks are done, which is before anything is painted.
      await tick();
      expect(look(chat, list)).toMatchObject({ rows: [], empty: false, says: null });
      await tick(300);
      expect(look(chat, list)).toMatchObject({ rows: [], empty: false, says: list.loading });
      release();
      await tick();
      expect(look(chat, list)).toMatchObject({ rows: ["Taxes"], empty: false, says: null });
    });

    it("sees none of them when theirs cannot be read, then or later", async () => {
      const chat = await leave();
      server.refuse = DOWN;
      chat.setAttribute("user-key", "bob");
      await tick();
      expect(look(chat, list)).toMatchObject({ rows: [], empty: false, says: list.unavailable });
      look(chat, list).retry?.click();
      await tick();
      expect(look(chat, list)).toMatchObject({ rows: [], empty: false, says: list.unavailable });
    });

    it("sees none of a list the last one asked for that comes late", async () => {
      const chat = await leave();
      const release = server.hold();
      list.read(chat);
      await tick();
      server.gate = Promise.resolve();
      server.rows = NEXT;
      chat.setAttribute("user-key", "bob");
      await tick();
      release();
      await tick();
      expect(look(chat, list).rows).toEqual(["Taxes"]);
      server.refuse = DOWN;
      list.read(chat);
      await tick();
      expect(look(chat, list)).toMatchObject({
        rows: ["Taxes"],
        says: "May be out of date. The list could not be refreshed.",
      });
    });
  });

  it.each(Object.entries(LISTS))(
    "clears %s of a chat handed over while it was off the page",
    async (_name, list) => {
      const chat = await mount(list, { "user-key": "ann" });
      list.read(chat);
      await tick();
      chat.remove();
      chat.setAttribute("user-key", "bob");
      const release = server.hold();
      await tick();
      document.body.prepend(chat);
      await tick();
      expect(look(chat, list)).toMatchObject({ rows: [], empty: false });
      release();
    },
  );

  it.each(Object.entries(LISTS))(
    "keeps the rows of %s when the person already here is named",
    async (_name, list) => {
      const chat = await mount(list);
      list.read(chat);
      await tick();
      const release = server.hold();
      chat.setAttribute("user-key", "ann");
      await tick();
      expect(look(chat, list).rows).toEqual(["Flights", "Hotels"]);
      release();
    },
  );

  it("draws no late runs of the last person's in a panel closed since", async () => {
    const list = LISTS["Continue a run"];
    const chat = await mount(list, { "user-key": "ann" });
    const release = server.hold();
    chat.openCheckpoints();
    await tick();
    chat.openThreads();
    server.gate = Promise.resolve();
    chat.setAttribute("user-key", "bob");
    await tick();
    release();
    await tick();
    expect(look(chat, list).rows).toEqual([]);
  });

  it("keeps the rows of <ag-ui-threads> when the same key is set again", async () => {
    const chat = await mount(RAIL, { "user-key": "ann" });
    const release = server.hold();
    chat.setAttribute("user-key", "ann");
    await tick();
    expect(look(chat, RAIL).rows).toEqual(["Flights", "Hotels"]);
    release();
  });

  it("asks a chat off the page for no list, whose store is still the last person's", async () => {
    const chat = await mount(RAIL, { "user-key": "ann" });
    chat.remove();
    chat.setAttribute("user-key", "bob");
    await tick();
    expect(look(chat, RAIL).rows).toEqual([]);
  });

  it("does not say that it loads over the rows it has, when the chat is given another store", async () => {
    const chat = await mount(RAIL);
    const release = server.hold();
    chat.conversationStore = new RemoteConversationStore("/threads/");
    RAIL.read();
    await tick(1000);
    expect(look(chat, RAIL)).toMatchObject({ rows: ["Flights", "Hotels"], says: null });
    release();
  });

  it("keeps Try again busy through a redraw of <ag-ui-threads>, and takes new words at once", async () => {
    const chat = await mount(RAIL);
    const list = document.querySelector(THREADS_TAG) as AgUiThreads;
    server.refuse = DOWN;
    RAIL.read();
    await tick();
    const release = server.hold();
    const retry = look(chat, RAIL).retry;
    retry?.click();
    list.shadowRoot?.querySelector<HTMLElement>(".delete")?.click();
    list.variant = "pills";
    expect(look(chat, RAIL).retry).toBe(retry);
    expect(retry?.getAttribute("aria-busy")).toBe("true");
    list.strings = { outdated: "Veraltet." };
    expect(look(chat, RAIL).says).toBe("Veraltet.");
    release();
    await tick();
  });

  it("shows none of one store's runs under another whose runs cannot be read", async () => {
    const list = LISTS["Continue a run"];
    const chat = await mount(list);
    list.read(chat);
    await tick();
    expect(look(chat, list).rows).toHaveLength(2);
    chat.conversationStore = new RemoteConversationStore("/threads/");
    server.refuse = DOWN;
    list.read(chat);
    await tick();
    expect(look(chat, list)).toMatchObject({ rows: [], says: list.unavailable });
  });

  it("drops a watched list of the last person's that comes late", async () => {
    const chat = await mount(RAIL, { "user-key": "ann", "data-threads-url": "" });
    chat.setAttribute("data-thread-status", "poll");
    const release = server.hold();
    chat.conversationStore = new RemoteConversationStore("/threads/");
    await tick();
    server.gate = Promise.resolve();
    server.rows = [];
    chat.setAttribute("user-key", "bob");
    await tick();
    release();
    await tick();
    expect(look(chat, RAIL).rows).toEqual([]);
  });

  describe("a change the server refuses", () => {
    const BUSY: Reply = { status: 409, body: { error: "a child still runs" } };
    const rail = (selector: string) => RAIL.root().querySelector<HTMLElement>(selector);
    const drawer = (chat: AgUiChat, selector: string) =>
      DRAWER.root(chat).querySelector<HTMLElement>(selector);

    beforeEach(() => {
      server.refuseWrites = BUSY;
    });

    it("puts a deleted row back in the drawer, and says why under it", async () => {
      const chat = await mount(DRAWER);
      chat.openThreads();
      await tick();
      drawer(chat, ".drawer-row-delete")?.click();
      drawer(chat, ".drawer-confirm-yes")?.click();
      await tick();
      expect(look(chat, DRAWER).rows).toEqual(["Flights", "Hotels"]);
      const line = drawer(chat, ".drawer-row-refused");
      expect(line?.textContent).toBe("This conversation could not be deleted: a child still runs");
      expect(line?.previousElementSibling?.textContent).toContain("Flights");
    });

    it("reads it out in the drawer only for a change asked for there", async () => {
      const chat = await mount(DRAWER);
      chat.openThreads();
      await tick();
      const line = () => drawer(chat, ".drawer-row-refused");
      for (const ask of [
        () => chat.deleteThread("t1"),
        () => chat.renameThread("t1", "Trip"),
      ] as const) {
        ask();
        await tick();
        expect(line()?.textContent).toContain("a child still runs");
        expect(line()?.hasAttribute("role")).toBe(false);
      }
      drawer(chat, ".drawer-row-rename")?.click();
      const field = drawer(chat, ".drawer-rename-input") as HTMLInputElement;
      field.value = "Trip";
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      await tick();
      expect(line()?.getAttribute("role")).toBe("alert");
      drawer(chat, ".drawer-row-delete")?.click();
      drawer(chat, ".drawer-confirm-yes")?.click();
      await tick();
      expect(line()?.getAttribute("role")).toBe("alert");
    });

    /** Keep the writes from being answered until the function returned is called. */
    function holdWrites(): () => void {
      let release = (): void => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
        if (init?.method !== undefined) {
          await held;
        }
        return server.fetch(url, init);
      });
      return release;
    }

    it.each([
      ["a delete of the conversation on screen", "t1", ["Hotels"]],
      ["a delete of another", "t2", ["Flights"]],
      ["a rename", "t2", ["Flights", "Trip"]],
    ])("puts back in <ag-ui-threads> %s asked for elsewhere", async (what, threadId, meanwhile) => {
      const chat = await mount(RAIL);
      await chat.switchThread("t1");
      await tick();
      const fetched = vi.spyOn(server, "fetch");
      for (const _time of ["once", "and again"]) {
        const answer = holdWrites();
        if (what === "a rename") {
          chat.renameThread(threadId, "Trip");
        } else {
          chat.deleteThread(threadId);
        }
        RAIL.read();
        await tick();
        expect(look(chat, RAIL).rows).toEqual(meanwhile);
        fetched.mockClear();
        answer();
        await tick();
        expect(look(chat, RAIL).rows).toEqual(["Flights", "Hotels"]);
        // Said where it was asked for, and read once by each list.
        expect(rail(".refused")).toBeNull();
        expect(fetched.mock.calls.filter(([, init]) => init?.method === undefined)).toHaveLength(2);
      }
    });

    it("puts it back while the list cannot be read either, and still says so", async () => {
      const chat = await mount(RAIL);
      await chat.switchThread("t1");
      await tick();
      const answer = holdWrites();
      server.refuse = DOWN;
      chat.deleteThread("t1");
      await tick();
      expect(look(chat, RAIL).rows).toEqual(["Hotels"]);
      answer();
      await tick();
      expect(look(chat, RAIL)).toMatchObject({
        rows: ["Flights", "Hotels"],
        says: "May be out of date. The list could not be refreshed.",
      });
    });

    it("reads no list again for a store the chat has left meanwhile", async () => {
      const chat = await mount(RAIL);
      await chat.switchThread("t1");
      await tick();
      const answer = holdWrites();
      chat.deleteThread("t1");
      await tick();
      const own = new SessionStorageStore("own");
      chat.conversationStore = own;
      RAIL.read();
      await tick();
      const listed = vi.spyOn(own, "listThreads");
      answer();
      await tick();
      // The drawer's own.
      expect(listed).toHaveBeenCalledTimes(1);
    });

    it("puts a title back in the drawer, the header and the tabs", async () => {
      const chat = await mount(DRAWER, { "data-tabs": "" });
      await chat.switchThread("t2");
      await chat.switchThread("t1");
      await tick();
      const title = chat.threadTitle;
      const titles = vi.fn();
      chat.addEventListener("ag-ui-thread-title", titles);
      for (const threadId of ["t1", "t2"]) {
        chat.renameThread(threadId, "Trip");
        await tick();
      }
      expect(chat.threadTitle).toBe(title);
      expect(look(chat, DRAWER).rows).toEqual(["Flights", "Hotels"]);
      expect(drawer(chat, ".drawer-row-refused")?.textContent).toBe(
        "This conversation could not be renamed: a child still runs",
      );
      // The new title, then the old one again, and nothing in between.
      expect(titles).toHaveBeenCalledTimes(2);
    });

    it("leaves a later rename of the same conversation alone", async () => {
      const chat = await mount(DRAWER);
      await chat.switchThread("t1");
      await tick();
      chat.renameThread("t1", "Trip");
      server.refuseWrites = null;
      chat.renameThread("t1", "Journey");
      await tick();
      expect(chat.threadTitle).toBe("Journey");
      expect(look(chat, DRAWER).rows).toEqual(["Journey", "Hotels"]);
      // The last change was made, so there is nothing to say of the one before.
      expect(drawer(chat, ".drawer-row-refused")).toBeNull();
    });

    it("says it once the first list has come, when a later listing overtook its own", async () => {
      const answers: ((rows: readonly ThreadMeta[]) => void)[] = [];
      class Slow extends SessionStorageStore {
        override listThreads(): Promise<readonly ThreadMeta[]> {
          return new Promise((resolve) => answers.push(resolve));
        }
        changeRefused(): Promise<ThreadRefusal> {
          return Promise.resolve({ reason: "a child still runs" });
        }
      }
      const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
      const mounted = mount(DRAWER, { "data-threads-url": "" }, chat);
      chat.conversationStore = new Slow();
      await mounted;
      chat.renameThread("t1", "Trip");
      await tick();
      chat.openThreads();
      for (const answer of answers) {
        answer(ROWS);
        await tick();
      }
      expect(look(chat, DRAWER).rows).toEqual(["Flights", "Hotels"]);
      expect(drawer(chat, ".drawer-row-refused")?.textContent).toContain("a child still runs");
    });

    it("says nothing in <ag-ui-threads> of a rename that a later one replaced", async () => {
      const chat = await mount(RAIL);
      for (const [title, refuse] of [
        ["Trip", BUSY],
        ["Journey", null],
      ] as const) {
        server.refuseWrites = refuse;
        rail(".rename")?.click();
        const field = rail(".rename-input") as HTMLInputElement;
        field.value = title;
        field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      }
      await tick();
      expect(look(chat, RAIL).rows).toEqual(["Journey", "Hotels"]);
      expect(rail(".refused")).toBeNull();
    });

    it("asks for no list once the chat is off the page", async () => {
      const chat = await mount(DRAWER);
      await tick();
      const fetched = vi.spyOn(server, "fetch");
      vi.stubGlobal("fetch", server.fetch);
      chat.renameThread("t1", "Trip");
      chat.remove();
      await tick();
      expect(fetched.mock.calls.map(([, init]) => init?.method ?? "GET")).toEqual(["PATCH", "GET"]);
    });

    it.each([
      [
        "the history drawer",
        DRAWER,
        ".drawer-row-delete",
        ".drawer-confirm-yes",
        "drawer-row-refused",
      ],
      ["<ag-ui-threads>", RAIL, ".delete", ".yes", "row-refused"],
    ] as const)(
      "takes what %s says of it away with the person",
      async (_name, list, remove, yes, part) => {
        const chat = await mount(list, { "user-key": "ann" });
        const find = (selector: string) => list.root(chat).querySelector<HTMLElement>(selector);
        list.read(chat);
        await tick();
        find(remove)?.click();
        find(yes)?.click();
        await tick();
        expect(find(`[part="${part}"]`)).not.toBeNull();
        const release = server.hold();
        chat.setAttribute("user-key", "bob");
        await tick();
        expect(find(`[part="${part}"]`)).toBeNull();
        release();
        await tick();
        expect(find(`[part="${part}"]`)).toBeNull();
      },
    );

    it("puts a deleted row back in <ag-ui-threads>, and says why after it until the next pick", async () => {
      const chat = await mount(RAIL);
      rail(".delete")?.click();
      rail(".yes")?.click();
      await tick();
      expect(look(chat, RAIL).rows).toEqual(["Flights", "Hotels"]);
      const line = rail(".refused") as HTMLElement;
      expect(line.textContent).toBe("This conversation could not be deleted: a child still runs");
      expect(line.parentElement?.previousElementSibling).toBe(rail(".row"));
      expect(line.getAttribute("role")).toBe("alert");

      RAIL.read();
      await tick();
      expect(rail(".refused")).toBe(line);
      expect(line.hasAttribute("role")).toBe(false);

      rail(".row-main")?.click();
      expect(rail(".refused")).toBeNull();
    });

    it("puts a title back in <ag-ui-threads>, in its own words without a reason", async () => {
      server.refuseWrites = { status: 500, body: null };
      const chat = await mount(RAIL);
      rail(".rename")?.click();
      const field = rail(".rename-input") as HTMLInputElement;
      field.value = "Trip";
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      expect(look(chat, RAIL).rows).toEqual(["Trip", "Hotels"]);
      await tick();
      expect(look(chat, RAIL).rows).toEqual(["Flights", "Hotels"]);
      expect(rail(".refused")?.textContent).toBe("This conversation could not be renamed.");
      expect(rail(".refused")?.getAttribute("role")).toBe("alert");

      rail(".rename")?.click();
      expect(rail(".refused")).toBeNull();
    });

    it("says it first in <ag-ui-threads> when the row is gone meanwhile", async () => {
      await mount(RAIL);
      rail(".delete")?.click();
      rail(".yes")?.click();
      server.rows = server.rows.slice(1);
      await tick();
      expect(rail(".list")?.firstElementChild?.textContent).toContain("could not be deleted");
      rail(".delete")?.click();
      expect(rail(".refused")).toBeNull();
    });

    it("says nothing of it to whoever comes next", async () => {
      const chat = await mount(RAIL, { "user-key": "ann" });
      rail(".delete")?.click();
      rail(".yes")?.click();
      chat.setAttribute("user-key", "bob");
      await tick();
      expect(rail(".refused")).toBeNull();
      expect(drawer(chat, ".drawer-row-refused")).toBeNull();
    });
  });
});
