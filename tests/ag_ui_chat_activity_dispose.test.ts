import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
}

/** A chat whose every run draws one activity, under a new id each run, through a mounting renderer. */
function mount(): { el: AgUiChat; mounted: Set<Node>; disposed: Node[] } {
  const mounted = new Set<Node>();
  const disposed: Node[] = [];
  let run = 0;
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        run += 1;
        emit.activity("widget", { run }, `w${run}`);
      },
    }).agent;
  el.registerActivityRenderer({
    type: "widget",
    render: () => {
      const node = document.createElement("div");
      node.className = "widget";
      mounted.add(node);
      return node;
    },
    dispose: (node) => {
      disposed.push(node);
      mounted.delete(node);
    },
  });
  document.body.appendChild(el);
  return { el, mounted, disposed };
}

/** Two stored threads, each holding one activity, the first being the one on screen. */
function seedThreads(el: AgUiChat): [string, string] {
  const store = el.conversationStore;
  const ids: string[] = [];
  for (const name of ["a", "b"]) {
    const thread = ids.length === 0 ? store.threadId() : (store.newThread?.() ?? "");
    store.saveMessages(thread, [
      { id: `u-${name}`, role: "user", content: "draw" },
      { id: `w-${name}`, role: "activity", activityType: "widget", content: {} },
    ] as unknown as Parameters<typeof store.saveMessages>[1]);
    ids.push(thread);
  }
  return [ids[0] as string, ids[1] as string];
}

describe("dispose on an element's activity", () => {
  it("is called for the drawn node on a new chat", async () => {
    const { el, mounted, disposed } = mount();
    await el.sendMessage("draw");
    await flush();
    const [drawn] = mounted;

    el.newChat();

    expect(disposed).toEqual([drawn]);
    expect(mounted.size).toBe(0);
  });

  it("is called for the leaving thread's node on a thread switch", async () => {
    const { el, mounted, disposed } = mount();
    const [first, second] = seedThreads(el);
    await el.switchThread(second);
    await flush();
    const [drawn] = mounted;

    await el.switchThread(first);
    await flush();

    expect(disposed).toEqual([drawn]);
    expect(mounted.size).toBe(1);
  });

  it("is called once on disconnect, and the reconnect draws afresh", async () => {
    const { el, mounted, disposed } = mount();
    const [, second] = seedThreads(el);
    await el.switchThread(second);
    await flush();
    const [drawn] = mounted;

    el.remove();

    expect(disposed).toEqual([drawn]);
    expect(mounted.size).toBe(0);

    document.body.appendChild(el);
    await flush();

    expect(disposed).toEqual([drawn]);
    expect(mounted.size).toBe(1);
    const redrawn = el.shadowRoot?.querySelector(".widget");
    expect(redrawn).not.toBeNull();
    expect(redrawn).not.toBe(drawn);

    el.remove();

    expect(disposed).toEqual([drawn, redrawn]);
  });
});
