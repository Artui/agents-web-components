import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { VoiceInput } from "../../src/ui/composer/voice_input.js";
import { attachCopyButtons } from "../../src/ui/excerpts/attach_copy_buttons.js";
import { buildApprovalFields } from "../../src/ui/interrupts/approval_fields.js";
import { PlaceChip } from "../../src/ui/place/place_chip.js";
import { ChildSessionLink } from "../../src/ui/progress/child_session_link.js";
import type { ChildSessionMessage } from "../../src/ui/progress/child_session_message.js";
import { renderChildSessionMessage } from "../../src/ui/progress/child_session_report.js";
import { renderResultRows } from "../../src/ui/progress/result_rows.js";
import {
  SubAgentPanel,
  type SubAgentStep,
  type SubAgentTask,
  type SubAgentUpdate,
} from "../../src/ui/progress/subagent_panel.js";
import { ToolStepGroup } from "../../src/ui/progress/tool_step_group.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
} from "../../src/widget.js";
import { drawSurface } from "../helpers/a2ui_surface.js";
import {
  CUSTOMERS,
  CUSTOMERS_TABLE,
  EXPORT_CATALOG,
  EXPORT_URL,
  exportRefresh,
  exportWidget,
} from "../helpers/export_widget.js";

import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";
import { installFakeMedia } from "../helpers/fake_media.js";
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

/** The states a surface's components name, which a widget list passes on. */
const SURFACE_STATES: readonly string[] = [
  "a2ui-text-caption",
  "a2ui-image-avatar",
  "a2ui-icon-unknown",
  "a2ui-button-control-primary",
  "a2ui-button-control-borderless",
  "a2ui-choice-picker-option-chip",
  "a2ui-choice-picker-option-selected",
  "a2ui-choice-picker-invalid",
  "a2ui-choice-picker-message-error",
  "a2ui-choice-picker-message-warning",
  "a2ui-check-box-input-invalid",
  "a2ui-check-box-message-error",
  "a2ui-check-box-message-warning",
  "a2ui-text-field-input-invalid",
  "a2ui-text-field-message-error",
  "a2ui-text-field-message-warning",
];

const SMALL = { id: "small", component: "Text", text: "Small", variant: "caption" };

/** `nodes` in a shadow root of their own, on a `div` a page can write a rule for. */
function hosted(...nodes: readonly Node[]): HTMLElement {
  const host = document.createElement("div");
  host.attachShadow({ mode: "open" }).append(...nodes);
  document.body.append(host);
  return host;
}

it("names a child session's link while the child waits on a person, and only then", () => {
  const receipt = { agentId: "helper", threadId: "c1", handle: null, shownName: null };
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
        agentHandle: null,
        shownName: null,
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
    const detail = exportWidget([CUSTOMERS_TABLE, SMALL], { customers: CUSTOMERS });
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

  it("is not the only state the list passes on: a surface's are too, and its plain parts are not", async () => {
    const [el, card] = await mount<AgUiWidgets>(WIDGETS_TAG);
    const at = (name: string) => reached(el, `${WIDGETS_TAG}::part(${name})`);
    expect(find(card, "a2ui-text")).not.toBeNull();
    expect(at("a2ui-text-caption")).toEqual([find(card, "a2ui-text-caption")]);
    expect(at("a2ui-text")).toEqual([]);
    const every = document.createElement("p");
    every.setAttribute("part", SURFACE_STATES.join(" "));
    find(card, "surface")?.replaceChildren(every);
    expect(SURFACE_STATES.filter((name) => at(name)[0] !== every)).toEqual([]);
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

const STEP: SubAgentUpdate = {
  phase: "started",
  delegationId: "d1",
  agent: "helper",
  status: null,
  tool: null,
  task: null,
};
const TASK: SubAgentTask = {
  taskId: "t1",
  reason: null,
  questionId: null,
  forced: null,
  attempt: null,
  message: null,
  question: null,
  answer: null,
  source: null,
  truncated: false,
};

/** The states of a sub-agent's panel a page's rule reaches, on the panel and on its line. */
function panelStates(host: HTMLElement, panel: SubAgentPanel): string[] {
  const states = ["running", "waiting", "finished", "failed", "cancelled", "unfinished"];
  const on = (own: string, node: Element | null) =>
    states.filter((state) => {
      const found = reached(host, `div::part(${own}-${state})`);
      expect(found.every((each) => each === node)).toBe(true);
      return found.length > 0;
    });
  const panelOwn = on("subagent", panel.element);
  expect(on("subagent-status", panel.element.querySelector(".subagent-status"))).toEqual(panelOwn);
  expect(reached(host, "div::part(subagent)")).toEqual([panel.element]);
  return panelOwn;
}

it("names what a sub-agent's panel is doing, on the panel and on its line", () => {
  const panel = new SubAgentPanel();
  const host = hosted(panel.element);
  const say = (phase: SubAgentStep, task: Partial<SubAgentTask> | null = null) => {
    panel.report({ ...STEP, phase, task: task === null ? null : { ...TASK, ...task } });
    return panelStates(host, panel);
  };
  expect(panelStates(host, panel)).toEqual([]);
  expect(say("started")).toEqual(["running"]);
  expect(say("question", { questionId: "q1" })).toEqual(["waiting"]);
  // Steered with the question still open: the glyph still waits, and so does the name.
  expect(say("steered", {})).toEqual(["waiting"]);
  expect(say("answered", { questionId: "q1" })).toEqual(["running"]);
  // A phase this client does not know spins, as its glyph does.
  expect(say("resting" as SubAgentStep)).toEqual(["running"]);
  expect(say("question", { questionId: "q2" })).toEqual(["waiting"]);
  for (const end of ["finished", "failed", "cancelled", "unfinished"] as const) {
    expect(say(end)).toEqual([end]);
  }
});

it("names a task in the background, and one asked to stop until it settles", () => {
  const panel = new SubAgentPanel();
  const host = hosted(panel.element);
  const is = (state: string) => reached(host, `div::part(subagent-${state})`).length === 1;
  panel.report(STEP);
  expect([is("background"), is("stopping")]).toEqual([false, false]);
  panel.report({ ...STEP, phase: "backgrounded", task: TASK });
  expect([is("background"), is("stopping")]).toEqual([true, false]);
  panel.report({ ...STEP, phase: "cancel_requested", task: { ...TASK, forced: false } });
  expect([is("background"), is("stopping"), is("running")]).toEqual([true, true, true]);
  panel.report({ ...STEP, phase: "cancelled" });
  expect([is("background"), is("stopping"), is("cancelled")]).toEqual([true, false, true]);

  const stopped = new SubAgentPanel();
  const other = hosted(stopped.element);
  stopped.report({ ...STEP, phase: "stop_requested" });
  expect(reached(other, "div::part(subagent-stopping)")).toEqual([stopped.element]);
});

it("names the Cancel that stops at once, and a Stop whose request is out", async () => {
  let answer: (result: { ok: true }) => void = () => {};
  const port = {
    available: () => true,
    send: async () => ({ ok: true }) as const,
    stop: () =>
      new Promise<{ ok: true }>((resolve) => {
        answer = resolve;
      }),
  };
  const task = new SubAgentPanel(DEFAULT_UI_STRINGS, port);
  const host = hosted(task.element);
  const force = () => reached(host, "div::part(subagent-cancel-force)");
  task.report({ ...STEP, phase: "backgrounded", task: TASK });
  expect(force()).toEqual([]);
  task.report({ ...STEP, phase: "cancel_requested", task: { ...TASK, forced: false } });
  expect(force()).toEqual([task.element.querySelector(".subagent-cancel")]);

  const panel = new SubAgentPanel(DEFAULT_UI_STRINGS, port);
  const card = document.createElement("div");
  card.setAttribute("data-status", "pending");
  const region = document.createElement("div");
  region.className = "tool-call-subagent";
  region.append(panel.element);
  card.append(region);
  const group = new ToolStepGroup(DEFAULT_UI_STRINGS, () => "full");
  const grouped = hosted(group.element);
  group.add(card, "delegate");
  panel.report({ ...STEP, phase: "stoppable" });
  const sending = () => [
    ...reached(grouped, "div::part(tool-group-stop-sending)"),
    ...reached(grouped, "div::part(subagent-stop-sending)"),
  ];
  group.refresh();
  expect(sending()).toEqual([]);
  const stop = panel.element.querySelector(".subagent-stop") as HTMLButtonElement;
  stop.click();
  group.refresh();
  expect(sending()).toEqual([group.element.querySelector(".tool-group-stop"), stop]);
  answer({ ok: true });
  await vi.waitFor(() => expect(stop.hasAttribute("aria-disabled")).toBe(false));
  group.refresh();
  expect(sending()).toEqual([]);
});

it("names how each call of a sub-agent went", () => {
  const panel = new SubAgentPanel();
  const host = hosted(panel.element);
  const call = (toolCallId: string, ok: boolean | null) =>
    panel.report({ ...STEP, phase: "tool_call", tool: { toolCallId, name: "search", ok } });
  const rows = (state: string) =>
    reached(host, `div::part(subagent-step-${state})`).map((row) =>
      row.getAttribute("data-tool-call-id"),
    );
  for (const id of ["a", "b", "c"]) {
    call(id, null);
  }
  expect(rows("running")).toEqual(["a", "b", "c"]);
  call("b", true);
  call("c", false);
  expect([rows("running"), rows("done"), rows("failed")]).toEqual([["a"], ["b"], ["c"]]);
  expect(reached(host, "div::part(subagent-step)")).toHaveLength(3);
});

it("names the kinds of a surface's components a page gives a look of its own", () => {
  const drawn = drawSurface({
    components: [
      {
        id: "root",
        component: "Column",
        children: ["body", "small", "face", "wide", "known", "none", "go", "main", "bare"],
      },
      { id: "body", component: "Text", text: "Body" },
      { id: "small", component: "Text", text: "Small", variant: "caption" },
      {
        id: "face",
        component: "Image",
        url: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
        variant: "avatar",
      },
      { id: "wide", component: "Image", url: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" },
      { id: "known", component: "Icon", name: "check" },
      { id: "none", component: "Icon", name: { "@path": "/icon" } },
      { id: "go", component: "Button", child: "go-text" },
      { id: "go-text", component: "Text", text: "Go" },
      { id: "main", component: "Button", child: "main-text", variant: "primary" },
      { id: "main-text", component: "Text", text: "Main" },
      { id: "bare", component: "Button", child: "bare-text", variant: "borderless" },
      { id: "bare-text", component: "Text", text: "Bare" },
    ],
    data: { icon: "no-such-icon" },
  });
  const host = hosted(drawn.node);
  const at = (part: string) => reached(host, `div::part(${part})`);
  const control = (id: string) => drawn.byId(id).querySelector("button");
  expect(at("a2ui-text-caption")).toEqual([drawn.byId("small")]);
  expect(at("a2ui-image-avatar")).toEqual([drawn.byId("face")]);
  expect(at("a2ui-icon-unknown")).toEqual([drawn.byId("none")]);
  expect(at("a2ui-button-control-primary")).toEqual([control("main")]);
  expect(at("a2ui-button-control-borderless")).toEqual([control("bare")]);
  expect(at("a2ui-image")).toHaveLength(2);
  expect(at("a2ui-text")).toHaveLength(5);
  expect(at("a2ui-button-control")).toHaveLength(3);
  drawn.model.set("/icon", "check");
  expect(at("a2ui-icon-unknown")).toEqual([]);
  expect(at("a2ui-icon")).toHaveLength(2);
});

it("names a chosen option, and one drawn as a chip", () => {
  const picker = (id: string, displayStyle?: string) => ({
    id,
    component: "ChoicePicker",
    options: [
      { label: "One", value: "one" },
      { label: "Two", value: "two" },
    ],
    value: { "@path": `/${id}` },
    displayStyle,
  });
  const drawn = drawSurface({
    components: [
      { id: "root", component: "Column", children: ["list", "chips"] },
      picker("list"),
      picker("chips", "chips"),
    ],
    data: { list: ["one"], chips: [] },
  });
  const host = hosted(drawn.node);
  const at = (part: string) =>
    reached(host, `div::part(a2ui-choice-picker-option${part})`).map((node) => node.textContent);
  expect(at("-selected")).toEqual(["One"]);
  expect(at("-chip")).toEqual(["One", "Two"]);
  (drawn.byId("list").querySelectorAll("input")[1] as HTMLInputElement).click();
  expect(at("-selected")).toEqual(["Two"]);
  expect(at("")).toEqual(["One", "Two", "One", "Two"]);
});

it("names an input's failing check by how bad it is, and the control it makes invalid", () => {
  const checks = [
    {
      condition: { "@call": "required", args: { value: { "@path": "/name" } } },
      message: "Needed.",
    },
  ];
  const drawn = drawSurface({
    components: [
      { id: "root", component: "Column", children: ["field", "box", "pick"] },
      { id: "field", component: "TextField", value: { "@path": "/text" }, "@checks": checks },
      { id: "box", component: "CheckBox", value: { "@path": "/on" }, "@checks": checks },
      {
        id: "pick",
        component: "ChoicePicker",
        options: [{ label: "One", value: "one" }],
        value: { "@path": "/pick" },
        "@checks": checks,
      },
    ],
    data: { text: "", on: false, pick: [], name: "" },
  });
  const host = hosted(drawn.node);
  const invalid = () =>
    ["text-field-input", "check-box-input", "choice-picker"].flatMap((own) =>
      reached(host, `div::part(a2ui-${own}-invalid)`),
    );
  const messages = (state: string) =>
    ["text-field", "check-box", "choice-picker"].flatMap((own) =>
      reached(host, `div::part(a2ui-${own}-message${state})`),
    );
  // Quiet until the user has been at each.
  expect([invalid(), messages("-error")]).toEqual([[], []]);
  const field = drawn.byId("field").querySelector("input") as HTMLInputElement;
  field.dispatchEvent(new Event("blur"));
  const box = drawn.byId("box").querySelector("input") as HTMLInputElement;
  const pick = drawn.byId("pick").querySelector("input") as HTMLInputElement;
  box.click();
  pick.click();
  expect(invalid()).toEqual([field, box, drawn.byId("pick")]);
  expect(messages("-error")).toEqual(messages(""));
  expect(messages("-error")).toHaveLength(3);
  expect(messages("-warning")).toEqual([]);
  drawn.model.set("/name", "Ada");
  expect([invalid(), messages("-error"), messages("-warning")]).toEqual([[], [], []]);
});

it("tells an input's warning from an error, and leaves its control valid", () => {
  const drawn = drawSurface({
    components: [
      { id: "root", component: "TextField", "@checks": [{ condition: { "@call": "warn" } }] },
    ],
    functions: { warn: () => ({ valid: false, severity: "warning", message: "Looks short." }) },
  });
  const host = hosted(drawn.node);
  drawn.node.querySelector("input")?.dispatchEvent(new Event("blur"));
  expect(reached(host, "div::part(a2ui-text-field-message-warning)")).toHaveLength(1);
  expect(reached(host, "div::part(a2ui-text-field-message-error)")).toEqual([]);
  expect(reached(host, "div::part(a2ui-text-field-input-invalid)")).toEqual([]);
});

it("names the mic button while it records and while the clip is transcribed", async () => {
  const media = installFakeMedia();
  try {
    let answer: (text: string) => void = () => {};
    const transcribe = () =>
      new Promise<string>((resolve) => {
        answer = resolve;
      });
    const voice = new VoiceInput({ transcribe, onText: () => {} });
    const host = hosted(voice.element);
    const states = () =>
      ["", "-recording", "-transcribing"].filter(
        (state) => reached(host, `div::part(voice-button${state})`).length === 1,
      );
    expect(states()).toEqual([""]);
    voice.element.click();
    await vi.waitFor(() => expect(voice.element.dataset["state"]).toBe("recording"));
    expect(states()).toEqual(["", "-recording"]);
    voice.element.click();
    await vi.waitFor(() => expect(voice.element.dataset["state"]).toBe("transcribing"));
    expect(states()).toEqual(["", "-transcribing"]);
    answer("hello");
    await vi.waitFor(() => expect(voice.element.dataset["state"]).toBe("idle"));
    expect(states()).toEqual([""]);
  } finally {
    media.restore();
  }
});

it("names the length counter while the text is past the limit", () => {
  const el = chat();
  el.setAttribute("maxlength", "10");
  document.body.append(el);
  const counter = el.shadowRoot?.querySelector(".composer-counter") as HTMLElement;
  const over = () => reached(el, "ag-ui-chat::part(composer-counter-over)");
  el.draft = "123456789";
  expect(counter.dataset["state"]).toBe("near");
  expect(over()).toEqual([]);
  expect(reached(el, "ag-ui-chat::part(composer-counter)")).toEqual([counter]);
  el.draft = "12345678901";
  expect(counter.dataset["state"]).toBe("over");
  expect(over()).toEqual([counter]);
  expect(reached(el, "ag-ui-chat::part(composer-counter)")).toEqual([counter]);
  // Straight to hidden, with no stop at near.
  el.draft = "";
  expect(over()).toEqual([]);
});

it("names what came of a press on a code block's Copy button, until it reverts", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    const bubble = document.createElement("div");
    bubble.innerHTML = "<pre><code>x = 1</code></pre>";
    attachCopyButtons(bubble, DEFAULT_UI_STRINGS);
    const copy = bubble.querySelector("button") as HTMLButtonElement;
    const host = hosted(bubble);
    const states = () =>
      ["", "-copied", "-failed"].filter(
        (state) => reached(host, `div::part(code-copy${state})`)[0] === copy,
      );
    expect(states()).toEqual([""]);
    copy.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(copy.dataset["state"]).toBe("copied");
    expect(states()).toEqual(["", "-copied"]);
    // Refused before the first answer reverts, so one name takes the other's place.
    write.mockRejectedValue(new Error("denied"));
    copy.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(copy.dataset["state"]).toBe("failed");
    expect(states()).toEqual(["", "-failed"]);
    await vi.advanceTimersByTimeAsync(1500);
    expect(copy.dataset["state"]).toBeUndefined();
    expect(states()).toEqual([""]);
  } finally {
    vi.useRealTimers();
    write.mockRestore();
  }
});

it("names an approval field by its control, and the control that refused", () => {
  const args = { note: "hi", seats: 4, projector: true, room: "oak", day: "2026-08-14" };
  const displays = new Map([
    ["room", { choices: [{ const: "oak" }, { const: "elm" }] }],
    ["day", { format: "date" }],
  ]);
  const build = (previous?: ReturnType<typeof buildApprovalFields>) =>
    buildApprovalFields(args, displays, DEFAULT_UI_STRINGS, previous ?? undefined);
  const form = build();
  const root = form?.root as HTMLElement;
  const host = hosted(root);
  const row = (key: string) => host.shadowRoot?.querySelector(`[data-key="${key}"]`);
  const kind = (name: string) => reached(host, `div::part(approval-field-kind-${name})`);
  expect(kind("text")).toEqual([row("note")]);
  expect(kind("number")).toEqual([row("seats")]);
  expect(kind("checkbox")).toEqual([row("projector")]);
  expect(kind("select")).toEqual([row("room")]);
  expect(kind("date")).toEqual([row("day")]);
  expect(reached(host, "div::part(approval-field)")).toEqual(Object.keys(args).map(row));

  const invalid = () => reached(host, "div::part(approval-field-input-invalid)");
  const seats = row("seats")?.querySelector("input") as HTMLInputElement;
  expect(invalid()).toEqual([]);
  seats.value = "";
  form?.read();
  expect(invalid()).toEqual([seats]);
  expect(reached(host, "div::part(approval-field-input)")).toHaveLength(5);
  // The same control in a form built over this one is still the one that refused.
  const next = build(form);
  root.replaceWith(next?.root as HTMLElement);
  expect(invalid()).toEqual([seats]);
  expect(reached(host, "div::part(approval-field-input)")).toHaveLength(5);
  seats.value = "6";
  next?.read();
  expect(invalid()).toEqual([]);
});
