/**
 * The saved widget a conversation is about: the chip a host puts in the
 * composer with `chatAbout`, the one context entry it sends, and when it goes.
 */

import type { Context, Message } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { WidgetReference } from "../src/ui/place/widget_reference.js";
import { FakeAgUiServer } from "./helpers/fake_ag_ui_server.js";
import { type FakeRunParams, makeFakeAgent } from "./helpers/fake_agent.js";

const INVOICES: WidgetReference = { id: "42", title: "Open invoices", include: "both" };
const STOCK: WidgetReference = { id: "7", title: "Stock", include: "data" };

let rounds: FakeRunParams[];

beforeEach(() => {
  defineChat();
  rounds = [];
  document.body.replaceChildren();
  sessionStorage.clear();
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

function create(attributes: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit, params) => {
        rounds.push(params);
        if (rounds.length === 1 && el.hasAttribute("data-two-rounds")) {
          emit.toolCall("c1", "look", {});
        } else {
          emit.textEnd("ok");
        }
        emit.runEnd();
      },
    }).agent;
  return el;
}

function mount(attributes: Record<string, string> = {}): AgUiChat {
  const el = create(attributes);
  document.body.append(el);
  return el;
}

const find = <T extends HTMLElement>(el: AgUiChat, selector: string) =>
  el.shadowRoot?.querySelector(selector) as T;
const chip = (el: AgUiChat) => find(el, ".reference");
const label = (el: AgUiChat) => (chip(el).hidden ? null : find(el, ".reference-label").textContent);

async function flush(): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    await Promise.resolve();
  }
}

async function send(el: AgUiChat): Promise<void> {
  await el.sendMessage("what is this");
  await flush();
}

function entries(round: FakeRunParams | undefined): unknown[] {
  return ((round?.context ?? []) as Context[])
    .filter(({ description }) => description === "widget")
    .map(({ value }) => JSON.parse(value) as unknown);
}

describe("chatAbout", () => {
  it("draws the widget's title beside the place chip, and puts the caret in the composer", () => {
    const el = mount({ "data-start-open": "" });
    expect(label(el)).toBeNull();
    el.chatAbout(INVOICES);
    expect(label(el)).toBe("Open invoices");
    expect(chip(el).title).toBe("The agent is told you are asking about Open invoices");
    expect(chip(el).previousElementSibling).toBe(find(el, ".place"));
    expect(el.shadowRoot?.activeElement).toBe(find(el, ".input"));
  });

  it("sends one entry naming the widget, after the place, and nothing more of it", async () => {
    const el = mount();
    el.getPlace = () => ({ label: "Dashboard" });
    // A page's own object may hold more: none of it is the agent's to read here.
    const more = { ...INVOICES, version: 3, data: { total: 310 } };
    el.chatAbout(more);
    await send(el);
    expect(((rounds[0]?.context ?? []) as Context[]).slice(-2)).toEqual([
      { description: "place", value: '{"label":"Dashboard"}' },
      { description: "widget", value: '{"id":"42","title":"Open invoices","include":"both"}' },
    ]);
  });

  it("is sent when the host replaces getContext, when the place is withheld, and on every turn", async () => {
    const el = mount();
    el.getPlace = () => ({ label: "Dashboard" });
    el.getContext = () => [];
    el.refreshPlace();
    find(el, ".place-toggle").click();
    el.chatAbout(INVOICES);
    await send(el);
    await send(el);
    expect(rounds[0]?.context).toHaveLength(1);
    expect(entries(rounds[0])).toEqual([INVOICES]);
    expect(entries(rounds[1])).toEqual([INVOICES]);
  });

  it("is sent on the round after a tool call too", async () => {
    const el = mount({ "data-two-rounds": "" });
    el.registerTool({
      name: "look",
      description: "",
      parameters: { type: "object", properties: {} },
      handler: () => "seen",
    });
    el.chatAbout(INVOICES);
    await send(el);
    await flush();
    expect(rounds).toHaveLength(2);
    expect(entries(rounds[1])).toEqual([INVOICES]);
  });

  it("lets the person pick what of the widget the agent is to look at", async () => {
    const el = mount();
    el.chatAbout(STOCK);
    const select = find<HTMLSelectElement>(el, ".reference-include");
    expect(select.value).toBe("data");
    expect([...select.options].map(({ value, text }) => [value, text])).toEqual([
      ["both", "Widget and data"],
      ["widget", "Widget only"],
      ["data", "Data only"],
    ]);
    select.value = "widget";
    select.dispatchEvent(new Event("change"));
    await send(el);
    expect(entries(rounds[0])).toEqual([{ ...STOCK, include: "widget" }]);
  });

  it("takes an include it does not know for both", async () => {
    const el = mount();
    el.chatAbout({ ...STOCK, include: "everything" as never });
    await send(el);
    expect(entries(rounds[0])).toEqual([{ ...STOCK, include: "both" }]);
  });

  it("shows the last widget it was given, and none for null", async () => {
    const el = mount();
    el.chatAbout(INVOICES);
    el.chatAbout(STOCK);
    expect(label(el)).toBe("Stock");
    el.chatAbout(null);
    expect(label(el)).toBeNull();
    await send(el);
    expect(entries(rounds[0])).toEqual([]);
  });

  it("is removed by the person, and focus goes back to the composer", async () => {
    const el = mount();
    el.chatAbout(INVOICES);
    const remove = find(el, ".reference-remove");
    expect(remove.getAttribute("aria-label")).toBe("Stop asking about Open invoices");
    remove.focus();
    remove.click();
    expect(label(el)).toBeNull();
    expect(el.shadowRoot?.activeElement).toBe(find(el, ".input"));
    await send(el);
    expect(entries(rounds[0])).toEqual([]);
  });
});

describe("when a chat stops being about a widget", () => {
  const turn = (id: string) => ({ id, role: "user", content: "before" }) as Message;

  it("lapses in a new conversation, so a host starts one first", async () => {
    const el = mount();
    await flush();
    el.chatAbout(INVOICES);
    el.newChat();
    expect(label(el)).toBeNull();
    el.newChat();
    el.chatAbout(STOCK);
    await send(el);
    expect(entries(rounds[0])).toEqual([STOCK]);
  });

  it("lapses on a switch to another conversation, ahead of a host listening for it", async () => {
    const el = create();
    const shown: string[] = [];
    el.addEventListener("ag-ui-thread", (event) => {
      const { detail } = event as CustomEvent<{ reason: string }>;
      shown.push(detail.reason);
      if (detail.reason === "switch") {
        el.chatAbout(STOCK);
      }
    });
    document.body.append(el);
    await flush();
    el.conversationStore.saveMessages("t1", [turn("u1")]);
    el.chatAbout(INVOICES);
    await el.switchThread("t1");
    expect(shown).toContain("switch");
    expect(label(el)).toBe("Stock");
  });

  it("stays where a fork goes on with the conversation", async () => {
    const server = new FakeAgUiServer();
    vi.stubGlobal("fetch", server.fetch);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-runs-url", "/agent/runs/");
    document.body.append(el);
    await settle();
    await el.sendMessage("one");
    await settle();
    const forked = el.threadId;
    el.chatAbout(INVOICES);
    el.openCheckpoints();
    await settle();
    find<HTMLTextAreaElement>(el, ".input").value = "instead";
    find(el, ".checkpoint-fork").click();
    await settle();
    expect(el.threadId).not.toBe(forked);
    expect(label(el)).toBe("Open invoices");
    // It is the fork's from here on: a reload of it keeps the widget, the thread it came from does not.
    await el.reload();
    expect(label(el)).toBe("Open invoices");
    await el.switchThread(forked as string);
    expect(label(el)).toBeNull();
  });

  it("goes with the conversation when it is deleted, and stays when another is", async () => {
    const el = mount();
    await send(el);
    el.conversationStore.saveMessages("t1", [turn("u1")]);
    el.chatAbout(INVOICES);
    el.deleteThread("t1");
    await flush();
    expect(label(el)).toBe("Open invoices");
    el.deleteThread(el.threadId as string);
    await flush();
    expect(label(el)).toBeNull();
  });

  it("lapses when the chat comes back to the page on another conversation", async () => {
    const el = mount({ id: "sales" });
    await send(el);
    el.chatAbout(INVOICES);
    el.remove();
    el.id = "stock";
    document.body.append(el);
    await flush();
    expect(label(el)).toBeNull();
  });

  it.each<[string, Record<string, string>]>([
    ["nobody in particular", {}],
    ["one user", { "user-key": "ana" }],
  ])(
    "stays through a reload and a move of the same conversation, for %s",
    async (_, attributes) => {
      const el = mount(attributes);
      await send(el);
      el.chatAbout(INVOICES);
      await el.reload();
      expect(label(el)).toBe("Open invoices");
      const box = document.createElement("div");
      document.body.append(box);
      box.append(el);
      await flush();
      expect(label(el)).toBe("Open invoices");
      expect(chip(el).previousElementSibling).toBe(find(el, ".place"));
    },
  );

  it("keeps one given before it connected, a new chat asked for first included", async () => {
    const el = create();
    el.newChat();
    el.chatAbout(INVOICES);
    document.body.append(el);
    await flush();
    expect(label(el)).toBe("Open invoices");
  });

  it("goes with the user, and stays for one who was only not known yet", async () => {
    const el = mount();
    await flush();
    el.chatAbout(INVOICES);
    el.setAttribute("user-key", "ana");
    await flush();
    expect(label(el)).toBe("Open invoices");
    el.setAttribute("user-key", "rui");
    // At once, not a moment later: nothing may read it as theirs in between.
    expect(label(el)).toBeNull();
    // Given to the new user in the same task, it is theirs.
    el.setAttribute("user-key", "eva");
    el.chatAbout(STOCK);
    await flush();
    expect(label(el)).toBe("Stock");
    el.removeAttribute("user-key");
    expect(label(el)).toBeNull();
  });

  it("goes with a user renamed by a listener while the chat first connects", async () => {
    const el = create({ "user-key": "ana", placement: "floating", "collapse-to": "none" });
    el.chatAbout(INVOICES);
    el.addEventListener("ag-ui-toggle", () => el.setAttribute("user-key", "rui"), { once: true });
    document.body.append(el);
    expect(el.userKey).toBe("rui");
    expect(label(el)).toBeNull();
  });

  it("is never sent as the next user's, though they ask in the task that named them", async () => {
    const el = mount({ "user-key": "ana" });
    await flush();
    el.chatAbout(INVOICES);
    el.setAttribute("user-key", "rui");
    await send(el);
    // The send went out, so this is not the silence of a run that never started.
    expect(rounds).toHaveLength(1);
    expect(entries(rounds[0])).toEqual([]);
  });

  it("goes with the user who left while the chat was off the page", async () => {
    const el = mount({ "user-key": "ana" });
    await flush();
    el.chatAbout(INVOICES);
    el.remove();
    el.setAttribute("user-key", "rui");
    document.body.append(el);
    expect(label(el)).toBeNull();
  });

  it("stays with the user who arrived while the chat was off the page, given to them there", async () => {
    const el = mount({ "user-key": "ana" });
    await send(el);
    el.remove();
    el.setAttribute("user-key", "rui");
    el.chatAbout(STOCK);
    document.body.append(el);
    await flush();
    expect(label(el)).toBe("Stock");
  });

  it("is left alone by a thread event a page dispatches with no detail", () => {
    const el = mount();
    el.chatAbout(INVOICES);
    el.dispatchEvent(new CustomEvent("ag-ui-thread"));
    expect(label(el)).toBe("Open invoices");
  });

  it("is not kept for another element of the same conversation", async () => {
    const el = mount();
    await send(el);
    el.chatAbout(INVOICES);
    el.remove();
    const next = mount();
    await flush();
    expect(label(next)).toBeNull();
  });
});
