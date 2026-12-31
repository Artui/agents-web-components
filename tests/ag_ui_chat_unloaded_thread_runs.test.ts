/** A run on the server, on a thread that could not be loaded: joined once the thread has loaded. */

import type { Message } from "@ag-ui/core";
import { describe, expect, it, vi } from "vitest";
import { THREAD_TITLE_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ThreadTitleDetail } from "../src/core/events/thread_title_detail.js";
import { MemoryStore } from "../src/core/memory_store.js";
import recorded from "./fixtures/detached_runs.json";
import {
  mount,
  replays,
  settle,
  shadow,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import { json, type Server, sse } from "./helpers/detached_server.js";
import { PARKED, ParkedThreadServer, parkedCard } from "./helpers/parked_thread_server.js";

const EARLIER = [
  { id: "u0", role: "user", content: "earlier question" },
  { id: "a0", role: "assistant", content: "earlier answer" },
];

const failure = (el: AgUiChat) => shadow(el).querySelector(".load-failure");

/** A chat that opened `t1`, whose run goes on, while the load of it answers 503. */
async function openedUnread(): Promise<{ el: AgUiChat; server: Server }> {
  const { el, server } = mount();
  server.stored.set("t1", EARLIER);
  server.running.add("t1");
  server.loadAnswers.push(() => json(503, {}));
  server.replays.push(() => sse(recorded.replayFromStart));
  await el.switchThread("t1");
  await settle();
  return { el, server };
}

describe("a run on a thread that could not be loaded", () => {
  useDetachedChat();

  it("is not joined until the thread has loaded", async () => {
    const { el, server } = await openedUnread();
    expect(replays(server)).toEqual([]);
    expect(el.running).toBe(false);

    shadow(el).querySelector<HTMLButtonElement>(".load-failure-retry")?.click();
    await settle();

    expect(failure(el)).toBeNull();
    expect(replays(server)).toHaveLength(1);
    expect(transcriptText(el)).toContain("partial answer and the rest");
  });

  it("loads the thread first when a check finds it going", async () => {
    const { el, server } = await openedUnread();
    server.loadAnswers.push(() => json(503, {}));
    await el.checkRuns();
    await settle();
    expect(failure(el)).not.toBeNull();
    expect(replays(server)).toEqual([]);
    const titles: string[] = [];
    el.addEventListener(THREAD_TITLE_EVENT, (event) => {
      titles.push((event as CustomEvent<ThreadTitleDetail>).detail.title);
    });

    await el.checkRuns();
    await settle();

    expect(failure(el)).toBeNull();
    expect(titles).toContain("earlier question");
    expect(replays(server)).toHaveLength(1);
    expect(transcriptText(el)).toContain("partial answer and the rest");
  });

  it("stays as it is when a host's store fails again under the check", async () => {
    const { el, server } = mount();
    const store = new MemoryStore();
    store.loadMessages = async () => EARLIER as readonly Message[];
    el.conversationStore = Object.assign(store, { loadFailed: () => true });
    server.running.add("t1");
    await el.switchThread("t1");
    await settle();
    const line = failure(el);
    expect(line).not.toBeNull();

    await el.checkRuns();
    await settle();

    expect(failure(el)).toBe(line);
    expect(replays(server)).toEqual([]);
  });

  it("offers no approval it waits on until the thread has loaded", async () => {
    const server = new ParkedThreadServer();
    server.loadDown = true;
    const { el } = mount();
    vi.stubGlobal("fetch", vi.fn(server.handle));
    void el.switchThread(PARKED);
    await settle();
    expect(failure(el)).not.toBeNull();
    expect(shadow(el).querySelector(".confirm button")).toBeNull();
    expect(el.running).toBe(false);

    server.loadDown = false;
    shadow(el).querySelector<HTMLButtonElement>(".load-failure-retry")?.click();
    await settle();

    expect(parkedCard(el).buttons).not.toEqual([]);
    expect(el.running).toBe(true);
  });
});
