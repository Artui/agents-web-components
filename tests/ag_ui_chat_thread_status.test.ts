import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, THREADS_CHANGE_EVENT } from "../src/constants.js";
import { AgUiChat } from "../src/core/ag_ui_chat.js";
import type {
  ClientConversationStore,
  ThreadMeta,
  ThreadStatus,
  ThreadsTransport,
} from "../src/core/conversation_store.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { ThreadsChangeDetail } from "../src/core/events/threads_change_detail.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import { RunFollower } from "../src/core/run_follower.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

type Listener = (threads: readonly ThreadMeta[]) => void;

interface Watched {
  readonly store: ClientConversationStore;
  readonly started: ThreadsTransport[];
  readonly stops: ReturnType<typeof vi.fn>[];
  readonly hand: (threads: readonly ThreadMeta[]) => void;
}

function watchedStore(): Watched {
  const inner = new SessionStorageStore("watched");
  const store: ClientConversationStore = {
    threadId: () => inner.threadId(),
    newThread: () => inner.newThread(),
    loadMessages: (id) => inner.loadMessages(id),
    saveMessages: (id, messages) => inner.saveMessages(id, messages),
    loadCheckpoint: (id) => inner.loadCheckpoint(id),
    saveCheckpoint: (id, checkpoint) => inner.saveCheckpoint(id, checkpoint),
    clear: (id) => inner.clear(id),
    listThreads: () => Promise.resolve([]),
    setActiveThread: (id) => inner.setActiveThread(id),
    renameThread: (id, title) => inner.renameThread(id, title),
  };
  const started: ThreadsTransport[] = [];
  const stops: ReturnType<typeof vi.fn>[] = [];
  let listener: Listener = () => undefined;
  store.watchThreads = (next, transport) => {
    listener = next;
    started.push(transport);
    const stop = vi.fn();
    stops.push(stop);
    return stop;
  };
  return { store, started, stops, hand: (threads) => listener(threads) };
}

function mount(store: ClientConversationStore, status: string | null): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  if (status !== null) {
    el.setAttribute("data-thread-status", status);
  }
  el.conversationStore = store;
  document.body.appendChild(el);
  return el;
}

const waiting: ThreadMeta = {
  threadId: "t-away",
  title: "Away",
  updatedAt: 2,
  preview: "",
  status: "waiting",
  unread: true,
};

describe("<ag-ui-chat> data-thread-status", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("watches its store while connected, by the transport the attribute names", () => {
    const watched = watchedStore();
    const el = mount(watched.store, "stream");

    expect(watched.started).toEqual(["stream"]);
    el.remove();
    expect(watched.stops[0]).toHaveBeenCalledTimes(1);
  });

  it("hands on each list it receives and counts the threads it lists unread", () => {
    const watched = watchedStore();
    const el = mount(watched.store, "poll");
    const seen: ThreadsChangeDetail[] = [];
    el.addEventListener(THREADS_CHANGE_EVENT, (event) => {
      seen.push((event as CustomEvent<ThreadsChangeDetail>).detail);
    });
    watched.hand([waiting]);

    expect(seen).toEqual([{ threads: [waiting] }]);
    expect(el.unread).toBe(1);
  });

  it("watches nothing without the attribute, or with a value it does not know", () => {
    const watched = watchedStore();
    mount(watched.store, null);
    mount(watched.store, "push");

    expect(watched.started).toEqual([]);
  });

  it("follows the attribute as it changes", () => {
    const watched = watchedStore();
    const el = mount(watched.store, "poll");
    el.setAttribute("data-thread-status", "stream");
    expect(watched.started).toEqual(["poll", "stream"]);
    expect(watched.stops[0]).toHaveBeenCalledTimes(1);

    el.removeAttribute("data-thread-status");
    expect(watched.stops[1]).toHaveBeenCalledTimes(1);
    expect(watched.started).toHaveLength(2);
  });

  it("moves the watch to a store assigned while connected, and hears no more of the old one", () => {
    const old = watchedStore();
    const el = mount(old.store, "poll");
    const next = watchedStore();
    el.conversationStore = next.store;

    expect(old.stops[0]).toHaveBeenCalledTimes(1);
    expect(old.started).toEqual(["poll"]);
    expect(next.started).toEqual(["poll"]);
    next.hand([waiting]);
    expect(el.unread).toBe(1);

    el.remove();
    expect(next.stops[0]).toHaveBeenCalledTimes(1);
  });

  it("keeps the watch it has when the same store is assigned again", () => {
    const watched = watchedStore();
    const el = mount(watched.store, "poll");
    el.conversationStore = watched.store;

    expect(watched.started).toEqual(["poll"]);
    expect(watched.stops[0]).not.toHaveBeenCalled();
  });

  it("stops the old store's watch for a store that cannot watch", () => {
    const watched = watchedStore();
    const el = mount(watched.store, "poll");
    el.conversationStore = new SessionStorageStore("plain");

    expect(watched.stops[0]).toHaveBeenCalledTimes(1);
  });

  it("starts no watch for a store assigned without the attribute", () => {
    const el = mount(watchedStore().store, null);
    const next = watchedStore();
    el.conversationStore = next.store;

    expect(next.started).toEqual([]);
  });

  it("watches a store assigned while out of the page once, when it is back", () => {
    const old = watchedStore();
    const el = mount(old.store, "poll");
    el.remove();
    const next = watchedStore();
    el.conversationStore = next.store;
    expect(next.started).toEqual([]);

    document.body.appendChild(el);
    expect(next.started).toEqual(["poll"]);
    expect(old.started).toEqual(["poll"]);
  });

  it("holds one watch through connecting and a change of user-key", async () => {
    const lists = vi.fn(() => Promise.resolve(Response.json({ threads: [] })));
    vi.stubGlobal("fetch", lists);
    const watching = vi.spyOn(RemoteConversationStore.prototype, "watchThreads");
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-threads-url", "/agent/threads/");
    el.setAttribute("data-thread-status", "poll");
    el.setAttribute("user-key", "ada");
    document.body.appendChild(el);
    expect(watching).toHaveBeenCalledTimes(1);

    el.setAttribute("user-key", "grace");
    expect(watching).toHaveBeenCalledTimes(2);
    expect(watching.mock.contexts[1]).toBe(el.conversationStore);
    el.remove();
    watching.mockRestore();
  });

  it("leaves a run log's poll alone when a store is assigned", () => {
    const starting = vi.spyOn(RunFollower.prototype, "start");
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-threads-url", "/agent/threads/");
    el.setAttribute("data-detach-runs", "");
    el.setAttribute("data-poll-runs", "");
    document.body.appendChild(el);
    el.conversationStore = watchedStore().store;

    expect(starting).toHaveBeenCalledTimes(1);
    el.remove();
    starting.mockRestore();
  });

  it("keeps the store an own, enumerable property, a subclass's own field included", () => {
    const first = watchedStore();
    class Redeclared extends AgUiChat {
      override conversationStore: ClientConversationStore = first.store;
    }
    customElements.define("redeclared-chat", Redeclared);
    const el = document.createElement("redeclared-chat") as Redeclared;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-thread-status", "poll");
    expect(Object.keys(el)).toContain("conversationStore");
    document.body.appendChild(el);
    expect(Object.keys(el)).toContain("conversationStore");
    expect(first.started).toEqual(["poll"]);

    const next = watchedStore();
    el.conversationStore = next.store;
    expect(first.stops[0]).toHaveBeenCalledTimes(1);
    expect(next.started).toEqual(["poll"]);
  });

  it("starts no watch from an attribute set while detached", () => {
    const watched = watchedStore();
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.conversationStore = watched.store;
    el.setAttribute("data-thread-status", "poll");

    expect(watched.started).toEqual([]);
  });

  it("watches nothing on a store that cannot", () => {
    const el = mount(new SessionStorageStore("plain"), "poll");

    expect(() => el.setAttribute("data-thread-status", "stream")).not.toThrow();
  });

  it("watches the server's list when data-threads-url is set", async () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();
    try {
      const el = document.createElement(ELEMENT_TAG) as AgUiChat;
      el.setAttribute("endpoint", "/agent/");
      el.setAttribute("data-threads-url", "/agent/threads/");
      el.setAttribute("data-thread-status", "stream");
      document.body.appendChild(el);
      await vi.advanceTimersByTimeAsync(0);

      const streamed = fetchMock.mock.calls.filter((call: unknown[]) => {
        const init = call[1] as RequestInit | undefined;
        return (
          (init?.headers as Record<string, string> | undefined)?.["Accept"] === "text/event-stream"
        );
      });
      expect(streamed.map((call: unknown[]) => call[0])).toEqual(["/agent/threads/"]);
      el.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads an answer watched in view once its run has settled, after the save", async () => {
    const order: string[] = [];
    const watched = watchedStore();
    watched.store.markRead = () => order.push("read");
    const el = mount(watched.store, null);
    el.setAttribute("data-start-open", "");
    el.setCollapsed(false);
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit) => {
          emit.runStart();
          emit.textEnd("an answer");
          order.push("run end");
          emit.runEnd();
        },
      }).agent;

    await el.sendMessage("hi");
    for (let i = 0; i < 10; i += 1) {
      await Promise.resolve();
    }

    expect(order).toEqual(["run end", "read"]);
  });

  it("reads an answer seen landing though the panel closed before its run settled", async () => {
    const order: string[] = [];
    const watched = watchedStore();
    watched.store.markRead = () => order.push("read");
    const el = mount(watched.store, null);
    el.setCollapsed(false);
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit) => {
          emit.runStart();
          emit.textEnd("an answer");
          el.setCollapsed(true);
          emit.runEnd();
        },
      }).agent;

    await el.sendMessage("hi");
    for (let i = 0; i < 10; i += 1) {
      await Promise.resolve();
    }

    expect(order).toEqual(["read"]);
  });

  describe("without data-detach-runs", () => {
    function row(el: AgUiChat, status: ThreadStatus): ThreadMeta {
      return { threadId: el.threadId ?? "", title: "", updatedAt: 1, preview: "", status };
    }

    async function sentThread(watched: Watched, el: AgUiChat): Promise<void> {
      await watched.store.saveMessages(el.threadId ?? "", [
        { id: "m1", role: "user", content: "hi" },
      ]);
    }

    it("stays silent for the setup, warns once for a run started elsewhere on the open thread", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const watched = watchedStore();
      const el = mount(watched.store, "stream");
      await sentThread(watched, el);
      watched.hand([row(el, "idle"), { ...waiting }]);
      expect(warn).not.toHaveBeenCalled();

      watched.hand([row(el, "running")]);
      watched.hand([row(el, "waiting")]);

      expect(warn).toHaveBeenCalledOnce();
      expect(String(warn.mock.calls[0]?.[0])).toContain("data-detach-runs");
      warn.mockRestore();
    });

    it("stays silent for the chat's own run, and for a stale list just after it", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const watched = watchedStore();
      const el = mount(watched.store, "stream");
      el.agentFactory = () =>
        makeFakeAgent({
          script: (emit) => {
            emit.runStarted("r1");
            watched.hand([row(el, "running")]);
            emit.textEnd("an answer");
            emit.runEnd();
          },
        }).agent;

      await el.sendMessage("hi");
      for (let i = 0; i < 10; i += 1) {
        await Promise.resolve();
      }
      watched.hand([row(el, "running")]);
      expect(warn).not.toHaveBeenCalled();

      watched.hand([row(el, "idle")]);
      watched.hand([row(el, "running")]);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    });
  });
});

describe("<ag-ui-chat> data-poll-runs", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function polling(attrs: Record<string, string>): AgUiChat {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-threads-url", "/agent/threads/");
    el.setAttribute("data-poll-runs", "");
    for (const [name, value] of Object.entries(attrs)) {
      el.setAttribute(name, value);
    }
    document.body.appendChild(el);
    return el;
  }

  it("warns once, naming data-detach-runs, when there is nothing to poll", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const el = polling({});
    el.setAttribute("data-poll-runs", "again");
    el.remove();
    document.body.appendChild(el);

    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).toContain("data-detach-runs");
    warn.mockRestore();
  });

  it("is silent with data-detach-runs", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    polling({ "data-detach-runs": "" }).remove();

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
