import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { PlaceChip } from "../../src/ui/place/place_chip.js";
import { ChildSessionLink } from "../../src/ui/progress/child_session_link.js";
import type { ChildSessionMessage } from "../../src/ui/progress/child_session_message.js";
import { renderChildSessionMessage } from "../../src/ui/progress/child_session_report.js";
import { renderResultRows } from "../../src/ui/progress/result_rows.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
} from "../../src/widget.js";
import {
  CUSTOMERS,
  CUSTOMERS_TABLE,
  EXPORT_CATALOG,
  EXPORT_URL,
  exportRefresh,
  exportWidget,
} from "../helpers/export_widget.js";

import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";
import { MentionsServer } from "../helpers/mentions_server.js";

/**
 * The states a page once saw only as an attribute on a part, each read as the page's own
 * `::part()` rule reaches it, while the state lasts and after it. A browser test: happy-dom
 * computes no cascade. The editors' states are in `editor_parts.browser.test.ts`, and a
 * surface's save in `a2ui_save.browser.test.ts`.
 */

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** The elements a page's rule for `selector` reaches, in the shadow tree of `el` and of the elements in it. */
function reached(el: Element, selector: string): Element[] {
  const sheet = document.createElement("style");
  // Not inherited and not seen, so only an element holding the part computes it.
  sheet.textContent = `${selector} { scroll-margin-top: 41px; }`;
  document.head.append(sheet);
  const inside = (root: Element): Element[] =>
    [...(root.shadowRoot?.querySelectorAll("*") ?? [])].flatMap((node) => [node, ...inside(node)]);
  const found = inside(el).filter((node) => getComputedStyle(node).scrollMarginTop === "41px");
  sheet.remove();
  return found;
}

/** `nodes` in a shadow root of their own, on a `div` a page can write a rule for. */
function hosted(...nodes: readonly Node[]): HTMLElement {
  const host = document.createElement("div");
  host.attachShadow({ mode: "open" }).append(...nodes);
  document.body.append(host);
  return host;
}

it("names a child session's link while the child waits on a person, and only then", () => {
  const receipt = { agentId: "helper", threadId: "c1", runId: null };
  const link = new ChildSessionLink(receipt, null, () => {});
  const host = hosted(link.element);
  const waiting = () => reached(host, "div::part(child-session-link-waiting)");
  link.update(DEFAULT_UI_STRINGS, "running", "helper");
  expect(waiting()).toEqual([]);
  link.update(DEFAULT_UI_STRINGS, "waiting", "helper");
  expect(waiting()).toEqual([link.element]);
  expect(reached(host, "div::part(child-session-link)")).toEqual([link.element]);
  link.update(DEFAULT_UI_STRINGS, "failed", "helper");
  expect(waiting()).toEqual([]);
  link.update(DEFAULT_UI_STRINGS, "waiting", "helper");
  link.update(DEFAULT_UI_STRINGS, null, "helper");
  expect(waiting()).toEqual([]);
  expect(reached(host, "div::part(child-session-link)")).toEqual([link.element]);
});

it("tells a child's question, and the report of a child that failed, from other reports", () => {
  const draw = (more: Partial<ChildSessionMessage>) =>
    renderChildSessionMessage(
      {
        origin: "task_output",
        agentName: "helper",
        threadId: "c1",
        body: "text",
        outcome: null,
        ...more,
      },
      DEFAULT_UI_STRINGS,
      false,
      "helper",
    );
  const plain = draw({});
  const done = draw({ outcome: "completed" });
  const failed = draw({ outcome: "failed" });
  const question = draw({ origin: "task_question" });
  const host = hosted(plain, done, failed, question);
  expect(reached(host, "div::part(child-report)")).toEqual([plain, done, failed, question]);
  expect(reached(host, "div::part(child-report-failed)")).toEqual([failed]);
  expect(reached(host, "div::part(child-report-question)")).toEqual([question]);
});

it("names the place, in the chip and in the bar, while the user withholds it", () => {
  const chip = new PlaceChip();
  chip.mount(new AbortController().signal, DEFAULT_UI_STRINGS);
  chip.update({ label: "Order 1", href: "/orders/1/" });
  const host = hosted(chip.element, chip.barElement);
  const withheld = () => [
    ...reached(host, "div::part(place-withheld)"),
    ...reached(host, "div::part(bar-place-withheld)"),
  ];
  const toggle = chip.element.querySelector("button") as HTMLButtonElement;
  expect(withheld()).toEqual([]);
  toggle.click();
  expect(withheld()).toEqual([chip.element, chip.barElement]);
  expect(reached(host, "div::part(place)")).toEqual([chip.element]);
  expect(reached(host, "div::part(bar-place)")).toEqual([chip.barElement]);
  toggle.click();
  expect(withheld()).toEqual([]);
  // Another place is shared again, with no press.
  toggle.click();
  chip.update({ label: "Order 2", href: "/orders/2/" });
  expect(withheld()).toEqual([]);
});

it("leaves a withheld place's label and detail their own colour, which their parts reach", async () => {
  const chip = new PlaceChip();
  const el = chat();
  document.body.append(el);
  chip.mount(new AbortController().signal, DEFAULT_UI_STRINGS);
  chip.update({ label: "Order 1", detail: "Shop", href: "/orders/1/" });
  el.shadowRoot?.append(chip.element);
  const page = document.createElement("style");
  page.textContent = "ag-ui-chat::part(place-withheld) { color: rgb(1, 2, 3); }";
  document.head.append(page);
  try {
    (chip.element.querySelector("button") as HTMLButtonElement).click();
    const colours = () =>
      [".place-label", ".place-detail"].map(
        (name) => getComputedStyle(chip.element.querySelector(name) as Element).color,
      );
    expect(getComputedStyle(chip.element).color).toBe("rgb(1, 2, 3)");
    expect(colours()).not.toContain("rgb(1, 2, 3)");
    page.textContent +=
      "ag-ui-chat::part(place-label), ag-ui-chat::part(place-detail) { color: rgb(4, 5, 6); }";
    expect(colours()).toEqual(["rgb(4, 5, 6)", "rgb(4, 5, 6)"]);
  } finally {
    page.remove();
  }
});

it("names what the catalog says a result row's value is", () => {
  const region = renderResultRows(
    { items: [{ note: "paid", due_at: "1 March", total: "12.00" }], page: 1 },
    {
      rows: "items",
      fields: {
        due_at: { role: "content", kind: "moment" },
        total: { role: "content", kind: "net amount" },
      },
    },
    DEFAULT_UI_STRINGS,
  ) as HTMLElement;
  const host = hosted(region);
  const row = (key: string) => region.querySelector(`[data-key="${key}"]`);
  expect(reached(host, "div::part(tool-card-field-kind-moment)")).toEqual([row("due_at")]);
  // The kind is the server's own word, and a space in it would end the part's name.
  expect(reached(host, "div::part(tool-card-field-kind-net-amount)")).toEqual([row("total")]);
  expect(reached(host, "div::part(tool-card-field)")).toEqual(
    ["due_at", "total", "note", "page"].map(row),
  );
  expect(row("total")?.getAttribute("data-kind")).toBe("net amount");
  expect(row("note")?.getAttribute("part")).toBe("tool-card-field");
});

function chat(): AgUiChat {
  defineChat();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.style.height = "500px";
  return el;
}

it("names the row the keys are on in a menu over the composer", async () => {
  const server = new MentionsServer();
  vi.stubGlobal("fetch", server.fetch);
  const el = chat();
  el.setAttribute("data-mentions-url", "/agent/mentions/");
  document.body.append(el);
  await vi.waitFor(() => expect(server.requests).toContain("/agent/mentions/"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  const root = el.shadowRoot as ShadowRoot;
  const rows = () => [...root.querySelectorAll("#mention-palette [role=option]")];
  const active = () => reached(el, "ag-ui-chat::part(skill-item-active)");
  root.querySelector("textarea")?.focus();
  await userEvent.keyboard("@");
  await vi.waitFor(() => expect(rows().length).toBeGreaterThan(1));
  expect(active()).toEqual([rows()[0]]);
  expect(reached(el, "ag-ui-chat::part(mention-item skill-item-active)")).toEqual([rows()[0]]);
  expect(reached(el, "ag-ui-chat::part(skill-manage skill-item-active)")).toEqual([]);
  await userEvent.keyboard("{ArrowDown}");
  expect(active()).toEqual([rows()[1]]);
  await userEvent.keyboard("{ArrowUp}");
  expect(active()).toEqual([rows()[0]]);
  expect(reached(el, "ag-ui-chat::part(mention-item)")).toEqual(rows());
  await userEvent.keyboard("{Escape}");
  expect(active()).toEqual([]);
});

it("needs no part for Stop: the element says that a run is in flight", async () => {
  let release: () => void = () => {};
  const handle = makeFakeAgent({
    script: async (emit: Emit) => {
      emit.runStart();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      emit.runEnd();
    },
  });
  const el = chat();
  el.agentFactory = () => handle.agent;
  document.body.append(el);
  const send = el.shadowRoot?.querySelector(".send") as HTMLElement;
  const stops = () => reached(el, "ag-ui-chat[data-running]::part(send)");
  expect(stops()).toEqual([]);
  void el.sendMessage("hello");
  await vi.waitFor(() => expect(send.dataset["state"]).toBe("running"));
  expect(stops()).toEqual([send]);
  await vi.waitFor(() => {
    release();
    expect(send.dataset["state"]).toBe("idle");
  });
  expect(stops()).toEqual([]);
});

describe("the line that says what came of it, on a widget", () => {
  let broken: Set<string>;

  beforeEach(() => {
    defineWidgets();
    broken = new Set();
    const detail = exportWidget([CUSTOMERS_TABLE], { customers: CUSTOMERS });
    vi.stubGlobal("fetch", async (url: string, { method = "GET" }: RequestInit = {}) => {
      const refreshing = url.endsWith("refresh/");
      const kind = url === EXPORT_URL ? "list" : refreshing ? "refresh" : method;
      if (broken.has(kind)) {
        return new Response(JSON.stringify({ error: "No." }), { status: 400 });
      }
      const row = { ...detail, scopes: ["personal", "shared"], deletable: true };
      return new Response(
        JSON.stringify(
          { list: { widgets: [row] }, refresh: exportRefresh({ customers: CUSTOMERS }) }[kind] ??
            detail,
        ),
      );
    });
  });

  async function mount<T extends AgUiWidget | AgUiWidgets>(tag: string): Promise<[T, AgUiWidget]> {
    const element = document.createElement(tag) as T;
    element.setAttribute("data-widgets-url", EXPORT_URL);
    element.setAttribute("widget-id", "1");
    element.catalog = EXPORT_CATALOG;
    document.body.append(element);
    const card = () =>
      (tag === WIDGET_TAG
        ? element
        : element.shadowRoot?.querySelector(WIDGET_TAG)) as unknown as AgUiWidget;
    await vi.waitFor(() => expect(find(card(), "export")?.checkVisibility()).toBe(true));
    return [element, card()];
  }

  const find = (el: Element, name: string) =>
    el.shadowRoot?.querySelector<HTMLElement>(`[part~="${name}"]`);
  const press = (el: Element, name: string) => find(el, name)?.click();

  it.each([WIDGET_TAG, WIDGETS_TAG])("is reached in %s while a refresh failed", async (tag) => {
    const [el, card] = await mount(tag);
    const failed = () => reached(el, `${tag}::part(status-failed)`);
    expect(failed()).toEqual([]);
    broken.add("refresh");
    press(card, "refresh");
    await vi.waitFor(() => expect(failed()).toEqual([find(card, "status")]));
    broken.clear();
    press(card, "refresh");
    await vi.waitFor(() => expect(failed()).toEqual([]));
    expect(reached(el, `${tag}::part(status)`)).toEqual([find(card, "status")]);
  });

  it.each([WIDGET_TAG, WIDGETS_TAG])("is reached in %s while an export failed", async (tag) => {
    const [el, card] = await mount(tag);
    let throws = true;
    el.exporters = [
      {
        id: "keep",
        label: "Keep",
        handler: () => {
          if (throws) {
            throw new Error("no");
          }
        },
      },
    ];
    const failed = () => reached(el, `${tag}::part(export-status-failed)`);
    const keep = async () => {
      press(card, "export");
      await vi.waitFor(() => expect(find(card, "export-question")?.checkVisibility()).toBe(true));
      [...(find(card, "export-formats")?.querySelectorAll("button") ?? [])]
        .find((each) => each.textContent === "Keep")
        ?.click();
    };
    await keep();
    await vi.waitFor(() => expect(failed()).toEqual([find(card, "export-status")]));
    throws = false;
    await keep();
    await vi.waitFor(() => expect(failed()).toEqual([]));
  });

  it.each([
    ["share", "PATCH"],
    ["delete", "DELETE"],
  ])("is reached through the list while a %s was refused", async (name, method) => {
    const [el, card] = await mount<AgUiWidgets>(WIDGETS_TAG);
    const failed = () => reached(el, `${WIDGETS_TAG}::part(${name}-status-failed)`);
    broken.add(method);
    press(card, name);
    expect(failed()).toEqual([]);
    press(card, `${name}-agree`);
    await vi.waitFor(() => expect(failed()).toEqual([find(card, `${name}-status`)]));
    expect(reached(el, `${WIDGETS_TAG}::part(${name}-status)`)).toEqual(failed());
    // Asked again, the line says nothing of the last time.
    press(card, `${name}-cancel`);
    press(card, name);
    await vi.waitFor(() => expect(failed()).toEqual([]));
  });

  it("is reached under the list while the list cannot be read", async () => {
    const [el] = await mount<AgUiWidgets>(WIDGETS_TAG);
    const failed = () => reached(el, `${WIDGETS_TAG}::part(widgets-status-failed)`);
    expect(failed()).toEqual([]);
    broken.add("list");
    await el.reload();
    expect(failed()).toEqual([find(el, "widgets-status")]);
    broken.clear();
    await el.reload();
    expect(failed()).toEqual([]);
  });
});
