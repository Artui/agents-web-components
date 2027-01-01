import { expect } from "vitest";
import { registerA2ui } from "../../src/a2ui.js";
import type { InboxRow } from "../../src/agents/types.js";
import { type AgUiAnswer, ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import { THREADS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { type AgUiInbox, defineInbox, INBOX_TAG, type InboxProvider } from "../../src/inbox.js";
import type { AgUiThreads } from "../../src/threads/ag_ui_threads.js";
import { defineThreads } from "../../src/threads/define_threads.js";
import type { ThreadRow, ThreadsChat } from "../../src/threads/types.js";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGETS_TAG,
  type WidgetStringsInput,
} from "../../src/widget.js";
import answers from "../fixtures/answers.json";
import recorded from "../fixtures/widgets.json";
import { chat, composing, type Options, type Tokens } from "./chat_controls.js";
import { all, one } from "./control_looks.js";
import {
  EXPORT_CATALOG,
  EXPORT_URL,
  exportRefresh,
  exportWidget,
  MONTHS,
  MONTHS_CHART,
} from "./export_widget.js";
import { makeFakeAgent } from "./fake_agent.js";

/**
 * The elements that stand on a page without a chat, and the places of a chat that share their
 * controls, each drawn with every control a browser test reads. `standaloneFetch` answers for all
 * of them.
 */

interface Placed<S> {
  readonly width?: number;
  readonly theme?: string;
  readonly tokens?: Tokens;
  readonly strings?: S;
  readonly parent?: HTMLElement;
}

/** Put an element on the page in a column `width` wide. */
function placed<E extends HTMLElement>(element: E, options: Placed<unknown>): E {
  const { width = 520, theme = "", tokens = {}, parent = document.body } = options;
  element.setAttribute("theme", theme);
  for (const [name, value] of Object.entries(tokens)) {
    element.style.setProperty(name, value);
  }
  const column = document.createElement("div");
  column.style.width = `${width}px`;
  column.append(element);
  parent.append(column);
  return element;
}

const text = (id: string, shown: string) => ({ id, component: "Text", text: shown });
const button = (id: string, variant: string) => ({
  id,
  component: "Button",
  child: `${id}-text`,
  variant,
  action: { event: { name: "mark_paid", context: { invoice: 7 } } },
});

/** Buttons of each variant in a row, and a choice drawn as chips. */
export const surfaceParts = (
  labels: readonly string[] = ["Pay", "Later"],
  choices: readonly string[] = ["Stable", "Beta", "Nightly"],
) => [
  { id: "buttons", component: "Row", children: ["pay", "later"] },
  button("pay", "primary"),
  text("pay-text", labels[0] as string),
  button("later", "default"),
  text("later-text", labels[1] as string),
  {
    id: "channel",
    component: "ChoicePicker",
    label: "Channel",
    displayStyle: "chips",
    options: choices.map((label, index) => ({ label, value: `c${index}` })),
    value: { "@path": "/channel" },
  },
];

/** The ones of them that stand by themselves; the rest are drawn inside these. */
const SHOWN = ["buttons", "channel"];
const DATA = { months: MONTHS };
const RUN = { thread_id: "t0", continuable: true };
const AT = Date.parse("2026-12-20T10:00:00Z");
const ROW = {
  id: "1",
  title: "Open invoices",
  mode: "live",
  pinned: true,
  savedAt: "2026-12-01T09:00:00Z",
  savedBy: null,
  deletable: true,
};

let widgetParts: readonly Record<string, unknown>[] = surfaceParts();
let widgetScope: "personal" | "shared" = "personal";

/** Where the widget is, and the scope its Share moves it to. */
const scoped = () => ({
  scope: widgetScope,
  scopes: [widgetScope === "shared" ? "personal" : "shared"],
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** What the page's server answers, for every element drawn here. */
export async function standaloneFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const url = String(input);
  if (url.startsWith("/answers/")) {
    const {
      status,
      content_type: type,
      body,
    } = answers[init.method === "POST" ? "postStream" : "getDone"];
    return new Response(body, { status, headers: { "content-type": type } });
  }
  if (url.startsWith("/runs/")) {
    return json({
      runs: [
        {
          ...RUN,
          run_id: "r2",
          parent_run_id: "r1",
          preview: "Import three events",
          started_at: new Date(AT).toISOString(),
        },
        {
          ...RUN,
          run_id: "r1",
          parent_run_id: null,
          preview: "What is on the board?",
          started_at: new Date(AT - 3_600_000).toISOString(),
        },
      ],
    });
  }
  if (url.startsWith(EXPORT_URL)) {
    if (url.endsWith("refresh/")) {
      return json(exportRefresh(DATA));
    }
    if (url.endsWith("actions/")) {
      return json(recorded.consent.body);
    }
    if (url === EXPORT_URL || url.includes("?")) {
      return json({
        widgets: [{ ...ROW, ...scoped() }],
        modes: { personal: ["live", "snapshot"], shared: ["live"] },
      });
    }
    const { actions } = recorded.detail.body;
    const detail = exportWidget(
      [MONTHS_CHART, { ...MONTHS_CHART, id: "year", title: "This year" }, ...widgetParts],
      DATA,
      { ...ROW, ...scoped(), actions },
    );
    const [{ createSurface }] = detail["operations"] as [
      { createSurface: { components: object[] } },
    ];
    Object.assign(createSurface.components[0] as object, {
      children: ["months", "year", ...SHOWN],
    });
    return json(detail);
  }
  return json({}, 404);
}

const interrupt = (id: string, destructive: boolean) => ({
  id: `int-${id}`,
  reason: "tool_call",
  message: "Archive the board?",
  toolCallId: id,
  metadata: { destructive, kind: "approval" },
});

/** The inbox drawn as a list, with a conversation that waits for an answer, and one on a destructive call. */
export async function inbox(
  options: Placed<AgUiInbox["strings"]> & { readonly destructive?: boolean } = {},
): Promise<AgUiInbox> {
  defineInbox();
  const waiting = (id: string, title: string, destructive: boolean) => ({
    threadId: id,
    runId: `run-${id}`,
    agentId: "board",
    title,
    updatedAt: AT,
    preview: "",
    status: "waiting",
    interrupts: [interrupt(id, destructive)],
  });
  const rows = [waiting("a", "Archive the old board", false)];
  if (options.destructive === true) {
    rows.push(waiting("b", "Empty the bin", true));
  }
  const provider = document.createElement("div") as unknown as InboxProvider;
  Object.assign(provider, {
    inbox: rows as unknown as InboxRow[],
    agents: [{ id: "board", name: "Board", endpoint: "/agents/board/" }],
    openThread: () => Promise.resolve(),
  });
  const element = document.createElement(INBOX_TAG) as AgUiInbox;
  element.setAttribute("variant", "list");
  if (options.strings !== undefined) {
    element.strings = options.strings;
  }
  placed(element, options);
  element.provider = provider;
  await expect.poll(() => all(element, ".action").length).toBe(2);
  return element;
}

/** A list of three conversations of a host's own, each to rename and to delete. */
export async function threads(
  options: Placed<AgUiThreads["strings"]> & {
    readonly variant?: "list" | "pills";
    readonly marks?: readonly Partial<ThreadRow>[];
  } = {},
): Promise<AgUiThreads> {
  defineThreads();
  const row = (threadId: string, title: string, more: Partial<ThreadRow> = {}): ThreadRow => ({
    threadId,
    title,
    updatedAt: AT,
    preview: "",
    ...more,
  });
  const [first, second, third] = options.marks ?? [{}, { status: "waiting" }, { unread: true }];
  const rows = [
    row("t0", "Standup notes", first),
    row("t1", "Quarterly budget", second),
    row("t2", "Release plan", third),
  ];
  const owner = Object.assign(document.createElement("div"), {
    threadId: "t0",
    conversationStore: { listThreads: () => Promise.resolve(rows) },
    switchThread: () => Promise.resolve(),
    deleteThread: () => {},
    renameThread: () => {},
  }) as unknown as ThreadsChat;
  const element = document.createElement(THREADS_TAG) as AgUiThreads;
  element.setAttribute("variant", options.variant ?? "list");
  element.setAttribute("data-rename", "");
  if (options.strings !== undefined) {
    element.strings = options.strings;
  }
  placed(element, options);
  element.chat = owner;
  await element.refresh();
  await expect.poll(() => all(element, ".row").length).toBe(3);
  return element;
}

/** Open the question the first row's Delete asks. */
export function confirming(list: AgUiThreads): HTMLElement[] {
  one(list, ".delete").click();
  return all(list, ".confirm button");
}

/** A pinned widget in its list, with every button a card can have. */
export async function savedWidget(
  options: Placed<WidgetStringsInput> & {
    readonly labels?: readonly string[];
    readonly choices?: readonly string[];
    readonly scope?: "personal" | "shared";
  } = {},
): Promise<AgUiWidget> {
  defineWidgets();
  widgetParts = surfaceParts(options.labels, options.choices);
  widgetScope = options.scope ?? "personal";
  const list = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  list.setAttribute("data-widgets-url", EXPORT_URL);
  list.setAttribute("chat-about", "");
  list.catalog = EXPORT_CATALOG;
  if (options.strings !== undefined) {
    list.strings = options.strings;
  }
  placed(list, options);
  const card = () => list.shadowRoot?.querySelector<AgUiWidget>("ag-ui-widget");
  const shown = (name: string) =>
    card()?.shadowRoot?.querySelector(`[part~="${name}"]`)?.checkVisibility() === true;
  await expect
    .poll(() =>
      ["pin", "refresh", "print", "export", "share", "delete"].filter((name) => !shown(name)),
    )
    .toEqual([]);
  await expect.poll(() => shown("a2ui-button-control")).toBe(true);
  return card() as AgUiWidget;
}

/** An answer read from its server and opened. */
export async function answer(options: Placed<AgUiAnswer["strings"]> = {}): Promise<AgUiAnswer> {
  defineAnswer();
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  element.setAttribute("src", "/answers/");
  element.setAttribute("skill", "explain-event");
  element.setAttribute("subject", "42");
  element.setAttribute("data-message-actions", "copy,feedback");
  if (options.strings !== undefined) {
    element.strings = options.strings;
  }
  placed(element, options);
  one(element, ".trigger").click();
  await expect.poll(() => all(element, ".regenerate").length).toBe(1);
  return element;
}

/** A chat that was sent a surface with the parts `savedWidget` draws. */
export async function surfaced(
  options: Options & {
    readonly labels?: readonly string[];
    readonly choices?: readonly string[];
  } = {},
): Promise<AgUiChat> {
  const el = chat(options, { endpoint: "/agent/", "data-widgets-url": EXPORT_URL });
  const { catalogId } = EXPORT_CATALOG;
  const components = [
    { id: "root", component: "Column", children: SHOWN },
    ...surfaceParts(options.labels, options.choices),
  ];
  const surface = { surfaceId: "s1", catalogId, components, dataModel: { channel: ["c0"] } };
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.activity(
          "a2ui-surface",
          { a2ui_operations: [{ version: "1.0", createSurface: surface }] },
          "a2ui-surface-1",
        );
        emit.runEnd();
      },
    }).agent;
  registerA2ui(el, { catalog: EXPORT_CATALOG });
  void el.sendMessage("the buttons");
  await expect.poll(() => all(el, '[part~="a2ui-button-control"]').length).toBe(2);
  return el;
}

/** The checkpoint menu, open on two runs, the newest of which offers both of its actions. */
export async function checkpoints(options: Options = {}, set: Tokens = {}): Promise<AgUiChat> {
  const el = chat(options, { endpoint: "/agent/", "data-runs-url": "/runs/", ...set });
  el.openCheckpoints();
  await expect.poll(() => all(el, ".checkpoint-row").length).toBe(2);
  // It opens by growing, and a box read on the way is a smaller one.
  await Promise.all((el.shadowRoot as ShadowRoot).getAnimations().map((each) => each.finished));
  return el;
}

/** A chat about a saved widget, with files attached and one of them refused. */
export async function chips(options: Options = {}): Promise<AgUiChat> {
  const el = await composing(options);
  el.chatAbout({ id: "1", title: "Open invoices", include: "both" });
  await expect.poll(() => all(el, ".reference").length).toBe(1);
  return el;
}
