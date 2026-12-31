import { describe, expect, it, vi } from "vitest";
import { AgUiAgents } from "../../src/agents/ag_ui_agents.js";
import { AgUiAnswer } from "../../src/answer/ag_ui_answer.js";
import { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { AgUiInbox } from "../../src/inbox/ag_ui_inbox.js";
import { AgUiRoutines } from "../../src/routines/ag_ui_routines.js";
import { AgUiThreads } from "../../src/threads/ag_ui_threads.js";
import { AgUiWidget } from "../../src/widget/ag_ui_widget.js";
import { testEarlyProperties } from "../helpers/early_properties_suite.js";

/**
 * A page can set properties on an element before the script that defines it has run. Only a real
 * browser says what the upgrade then makes of them.
 */

testEarlyProperties();

let tags = 0;

/** `markup` on the page with no class yet, `early` set on it, and then the class `type`. */
function upgraded<T extends HTMLElement>(
  type: new () => T,
  markup: Readonly<Record<string, string>>,
  early: Readonly<Record<string, unknown>>,
): T {
  tags += 1;
  const tag = `upgraded-${tags}`;
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(markup)) {
    el.setAttribute(name, value);
  }
  document.body.append(el);
  Object.assign(el, early);
  customElements.define(tag, class extends (type as new () => HTMLElement) {});
  return el as T;
}

function answering(body: unknown) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json(body));
}

describe("a property set before the class was defined, over the markup", () => {
  it("caps the composer of <ag-ui-chat> at its maxLength", () => {
    const el = upgraded(AgUiChat, {}, { maxLength: 12 });
    expect(el.shadowRoot?.querySelector("textarea")?.maxLength).toBe(12);
  });

  it("keeps an <ag-ui-answer> it closed from asking for its answer", async () => {
    const fetched = answering({});
    const el = upgraded(
      AgUiAnswer,
      { src: "/answers/", skill: "summary", subject: "7", open: "" },
      { open: false },
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(el.hasAttribute("open")).toBe(false);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("mounts the chat of <ag-ui-agents> on its agent, and on no other first", async () => {
    answering({ agents: ["echo", "status"].map((id) => ({ id, title: id })) });
    const chat = document.createElement("div");
    const mounted: unknown[] = [];
    const heard = new AbortController();
    document.addEventListener(
      "ag-ui-agent-change",
      (event) => mounted.push((event as CustomEvent).detail.agent.id),
      { signal: heard.signal },
    );
    const el = upgraded(
      AgUiAgents,
      { agent: "echo", "data-agents-url": "/agents/" },
      { agent: "status", chat },
    );
    await vi.waitFor(() => expect(el.agent).toBe("status"));
    heard.abort();
    expect(el.chat).toBe(chat);
    expect(mounted).toEqual(["status"]);
  });

  it("reads the list of an <ag-ui-routines> through its chat from the first request", async () => {
    const fetched = answering([]);
    const request = vi.fn(async () => Response.json([]));
    const chat = Object.assign(document.createElement("div"), { request });
    upgraded(AgUiRoutines, { "data-routines-url": "/routines/" }, { chat });
    await vi.waitFor(() => expect(request).toHaveBeenCalled());
    expect(fetched).not.toHaveBeenCalled();
  });

  it("places the list of an <ag-ui-inbox> it opened as one opened on the page", () => {
    const placed = (el: AgUiInbox) => {
      const panel = el.shadowRoot?.querySelector(".panel") as HTMLElement;
      const { x, y, width, height } = panel.getBoundingClientRect();
      el.remove();
      return { x, y, width, height };
    };
    const early = placed(upgraded(AgUiInbox, {}, { open: true }));
    const later = upgraded(AgUiInbox, {}, {});
    later.open = true;
    expect(early).toEqual(placed(later));
    expect(early.height).toBeGreaterThan(0);
  });

  it("draws an <ag-ui-threads> as its variant, not the markup's", () => {
    const el = upgraded(AgUiThreads, { variant: "list" }, { variant: "pills" });
    expect(el.getAttribute("variant")).toBe("pills");
    expect(el.variant).toBe("pills");
  });

  it("fetches an <ag-ui-widget> whose catalog is refused, and says why", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetched = answering({});
    const el = upgraded(
      AgUiWidget,
      { "data-widgets-url": "/widgets/", "widget-id": "42" },
      { catalog: { catalogId: "", components: {}, renderers: {} } },
    );
    await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(error.mock.calls[0]?.[0]).toBe(`<${el.localName}>: "catalog" could not be set`);
    expect(el.catalog).toBeNull();
  });
});
