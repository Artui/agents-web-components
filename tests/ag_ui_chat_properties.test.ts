/**
 * React 19 assigns the property of a custom element where it has one, and `undefined` when the
 * prop goes away: each attribute-backed setter of `<ag-ui-chat>` takes its attribute off then, and
 * a field left `undefined` is read as its default.
 */
import type { RunAgentInput } from "@ag-ui/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineAnswer } from "../src/answer/define_answer.js";
import {
  ANSWER_TAG,
  ELEMENT_TAG,
  PAGE_MAP_CONTEXT,
  TOGGLE_EVENT,
  WIDGET_TAG,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { defineWidget } from "../src/widget/define_widget.js";
import { type Round, says, scriptedRounds } from "./helpers/scripted_rounds.js";

defineAnswer();
defineChat();
defineWidget();

const chat = (): AgUiChat => document.createElement(ELEMENT_TAG) as AgUiChat;

describe("<ag-ui-chat> properties taken away", () => {
  it.each([
    ["endpoint", "endpoint", "/agent/", ""],
    ["userKey", "user-key", "ada", ""],
    ["userName", "user-name", "Ada", ""],
    ["credentials", "credentials", "include", null],
    ["toolDisplay", "data-tool-display", "full", "grouped"],
    ["toolGroupDisplay", "data-tool-group-display", "full", "compact"],
    ["starters", "data-starters", ["Help"], []],
    ["detachRuns", "data-detach-runs", true, false],
    ["retryUnauthorized", "data-retry-unauthorized", true, false],
    ["retryUnauthorizedRun", "data-retry-unauthorized-run", true, false],
  ] as const)("%s removes %s", (property, attribute, value, unset) => {
    const el = chat();

    for (const taken of [undefined, null]) {
      Object.assign(el, { [property]: value });
      expect(el.hasAttribute(attribute)).toBe(true);

      Object.assign(el, { [property]: taken });
      expect(el.hasAttribute(attribute)).toBe(false);
      expect(el[property]).toEqual(unset);

      // Taken away twice, it stays away.
      Object.assign(el, { [property]: taken });
      expect(el.hasAttribute(attribute)).toBe(false);
    }
  });

  it("collapsed expands, and says so as a boolean", () => {
    const el = chat();
    document.body.append(el);
    const toggled = vi.fn();
    el.addEventListener(TOGGLE_EVENT, (event) => toggled((event as CustomEvent).detail));
    el.collapsed = true;

    Object.assign(el, { collapsed: undefined });

    expect(el.hasAttribute("collapsed")).toBe(false);
    expect(el.collapsed).toBe(false);
    expect(toggled.mock.lastCall).toEqual([{ collapsed: false }]);
    el.remove();
  });
});

/** The events of a call of `name` with `args`. */
function calls(name: string, args: Readonly<Record<string, unknown>> = {}): readonly unknown[] {
  return [
    { type: "TOOL_CALL_START", toolCallId: "tc1", toolCallName: name },
    { type: "TOOL_CALL_ARGS", toolCallId: "tc1", delta: JSON.stringify(args) },
    { type: "TOOL_CALL_END", toolCallId: "tc1" },
  ];
}

/** A round that calls `name`, then answers. */
const calling =
  (name: string, args?: Readonly<Record<string, unknown>>): Round =>
  (at) =>
    at === 0 ? calls(name, args) : says("done");

interface Setup {
  readonly round?: Round;
  readonly attributes?: Readonly<Record<string, string>>;
  readonly prepare?: (el: AgUiChat) => void;
}

/** A chat on the real `HttpAgent`, set up by `prepare`, mounted. */
function mounted({ round = () => says("done"), attributes = {}, prepare }: Setup = {}) {
  return scriptedRounds(
    (fetch) => vi.stubGlobal("fetch", fetch),
    round,
    attributes,
    prepare ?? (() => {}),
  );
}

/** As React 19 takes a prop away. */
function takeAway(el: Element, ...names: readonly string[]): void {
  Object.assign(el, Object.fromEntries(names.map((name) => [name, undefined])));
}

function pick(el: AgUiChat, handler = vi.fn(() => "ok"), destructive = false) {
  el.registerTool({
    name: "pick",
    description: "",
    parameters: { type: "object", properties: {}, "x-destructive": destructive },
    handler,
  });
  return handler;
}

function find(el: Element, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

async function drawnIn(el: Element, selector: string): Promise<void> {
  await vi.waitFor(() => expect(find(el, selector)).not.toBeNull());
}

function context(input: RunAgentInput | undefined): string[] {
  return (input?.context ?? []).map((entry) => entry.description);
}

const PAGE = () => ({ route: "/here/", fields: [], buttons: [] });
const HERE = [{ id: "here", title: "Here", path: window.location.pathname }];

const FIELDS: readonly (readonly [string, () => Promise<void>])[] = [
  [
    "agentFactory",
    async () => {
      const { el, asked } = mounted();
      takeAway(el, "agentFactory");
      await el.sendMessage("hi");
      expect(asked).toHaveLength(1);
    },
  ],
  [
    "getTools",
    async () => {
      const { el, asked } = mounted();
      pick(el);
      takeAway(el, "getTools");
      await el.sendMessage("hi");
      expect(asked[0]?.input.tools.map((tool) => tool.name)).toContain("pick");
    },
  ],
  [
    "getContext",
    async () => {
      const { el, asked } = mounted();
      el.getPageMap = PAGE;
      takeAway(el, "getContext");
      await el.sendMessage("hi");
      expect(context(asked[0]?.input)).toContain(PAGE_MAP_CONTEXT);
    },
  ],
  [
    "getPageMap",
    async () => {
      const { el, asked } = mounted();
      el.getPageMap = PAGE;
      takeAway(el, "getPageMap");
      await el.sendMessage("hi");
      expect(context(asked[0]?.input)).not.toContain(PAGE_MAP_CONTEXT);
      expect(asked[0]?.input.tools.map((tool) => tool.name)).not.toContain("read_page");
    },
  ],
  [
    "autoInjectPageMap",
    async () => {
      const { el, asked } = mounted();
      el.getPageMap = PAGE;
      takeAway(el, "autoInjectPageMap");
      await el.sendMessage("hi");
      expect(context(asked[0]?.input)).toContain(PAGE_MAP_CONTEXT);
    },
  ],
  [
    "routeMap",
    async () => {
      const { el, asked } = mounted();
      el.routeMap = HERE;
      takeAway(el, "routeMap");
      await el.sendMessage("hi");
      expect(asked).toHaveLength(1);
    },
  ],
  [
    "getPlace",
    async () => {
      const { el, asked } = mounted();
      el.routeMap = HERE;
      el.getPlace = () => null;
      takeAway(el, "getPlace");
      await el.sendMessage("hi");
      expect(JSON.stringify(asked[0]?.input.context)).toContain("Here");
    },
  ],
  [
    "navigate",
    async () => {
      const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
      const { el } = mounted({ round: calling("navigate_to_route", { route_id: "there" }) });
      el.routeMap = [{ id: "there", path: "/there/" }];
      takeAway(el, "navigate");
      await el.sendMessage("go");
      expect(assign).toHaveBeenCalledWith("/there/");
      expect(el.conversationStore.loadCheckpoint(el.threadId as string)).toEqual({
        toolCallId: "tc1",
      });
    },
  ],
  [
    "resolvePageTarget",
    async () => {
      const target = document.body.appendChild(document.createElement("div"));
      target.id = "target";
      const scrolled = vi.fn();
      target.scrollIntoView = scrolled;
      const { el } = mounted({
        round: calling("scroll_to", { target: "#target" }),
        attributes: { "data-page-actions": "scroll" },
      });
      takeAway(el, "resolvePageTarget");
      await el.sendMessage("show it");
      expect(scrolled).toHaveBeenCalled();
    },
  ],
  [
    "navigationResult",
    async () => {
      const store = new SessionStorageStore("/agent/");
      const threadId = store.threadId();
      store.saveMessages(threadId, [
        {
          id: "a1",
          role: "assistant",
          toolCalls: [{ id: "n1", type: "function", function: { name: "go", arguments: "{}" } }],
        },
      ]);
      store.saveCheckpoint(threadId, { toolCallId: "n1" });
      const { asked } = mounted({
        prepare: (el) => {
          el.conversationStore = store;
          takeAway(el, "navigationResult");
        },
      });
      await vi.waitFor(() => expect(asked).toHaveLength(1));
      expect(JSON.stringify(asked[0]?.input.messages)).toContain("navigated");
    },
  ],
  [
    "skillContext",
    async () => {
      const skills = [{ name: "sum", title: "Sum", prompt: "Summarize this.", chip: true }];
      const { el, asked } = mounted({
        attributes: { "data-skills": JSON.stringify(skills), "data-prompt-chips": "true" },
      });
      takeAway(el, "skillContext");
      await drawnIn(el, ".skill-chip");
      find(el, ".skill-chip")?.click();
      await vi.waitFor(() => expect(asked).toHaveLength(1));
    },
  ],
  [
    "toolSummaries",
    async () => {
      const { el, asked } = mounted({ round: calling("pick") });
      pick(el);
      takeAway(el, "toolSummaries");
      await el.sendMessage("hi");
      expect(asked).toHaveLength(2);
    },
  ],
  [
    "askUserRenderer",
    async () => {
      // A renderer that cannot be called falls back to the card, with a warning.
      const warn = vi.spyOn(console, "warn");
      const { el } = mounted({ round: calling("ask_user", { question: "Which?" }) });
      el.askUser = true;
      takeAway(el, "askUserRenderer");
      void el.sendMessage("ask me");
      await drawnIn(el, ".question");
      expect(warn).not.toHaveBeenCalled();
    },
  ],
  [
    "approvalRenderer",
    async () => {
      // A renderer that cannot be called falls back to the card, with a warning.
      const warn = vi.spyOn(console, "warn");
      const outcome = { type: "interrupt", interrupts: [{ id: "i1", reason: "tool_call" }] };
      const { el } = mounted({ round: () => [{ type: "RUN_FINISHED", outcome }] });
      takeAway(el, "approvalRenderer");
      void el.sendMessage("do it");
      await drawnIn(el, ".approval");
      expect(warn).not.toHaveBeenCalled();
    },
  ],
  [
    "confirmationRenderer",
    async () => {
      // A renderer that cannot be called falls back to the card, with a warning.
      const warn = vi.spyOn(console, "warn");
      const { el } = mounted({ round: calling("pick") });
      pick(el, undefined, true);
      takeAway(el, "confirmationRenderer");
      void el.sendMessage("do it");
      await drawnIn(el, ".confirm");
      expect(warn).not.toHaveBeenCalled();
    },
  ],
  [
    "confirmPredicate",
    async () => {
      const { el } = mounted({ round: calling("pick") });
      const handler = pick(el);
      takeAway(el, "confirmPredicate");
      await el.sendMessage("do it");
      expect(handler).toHaveBeenCalled();
    },
  ],
  [
    "messageActions",
    async () => {
      const warn = vi.spyOn(console, "warn");
      const { el } = mounted();
      takeAway(el, "messageActions");
      await el.sendMessage("hi");
      expect(find(el, ".message--assistant")).not.toBeNull();
      expect(warn).not.toHaveBeenCalled();
    },
  ],
  [
    "formatRelativeTime",
    async () => {
      const { el } = mounted();
      takeAway(el, "formatRelativeTime");
      await el.sendMessage("hi");
      el.openThreads();
      await vi.waitFor(() => expect(find(el, ".drawer-row-time")?.textContent).toBeTruthy());
    },
  ],
  [
    "uploadHandler",
    async () => {
      const { el } = mounted({ prepare: (chat) => takeAway(chat, "uploadHandler") });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(find(el, ".attach-btn")?.hidden).toBe(true);
    },
  ],
  [
    "transcribeHandler",
    async () => {
      const { el } = mounted({ prepare: (chat) => takeAway(chat, "transcribeHandler") });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(find(el, ".voice-btn")).toBeNull();
    },
  ],
  [
    "conversationStore, taken away from a chat on the page",
    async () => {
      const own = new SessionStorageStore("own");
      const { el, asked } = mounted({
        attributes: { "user-key": "ada" },
        prepare: (chat) => {
          chat.conversationStore = own;
        },
      });
      takeAway(el, "conversationStore");
      await el.sendMessage("hi");
      expect(asked).toHaveLength(1);
      // Kept where a chat that was given no store keeps it.
      const saved = Object.keys(sessionStorage).filter((key) =>
        key.includes(asked[0]?.input.threadId as string),
      );
      expect(saved).not.toEqual([]);
      expect(saved.filter((key) => !key.includes("#ada:"))).toEqual([]);
    },
  ],
  [
    "conversationStore, taken away before the chat connects",
    async () => {
      const { el, asked } = mounted({ prepare: (chat) => takeAway(chat, "conversationStore") });
      await el.sendMessage("hi");
      expect(asked).toHaveLength(1);
    },
  ],
  [
    "conversationStore, under data-threads-url",
    async () => {
      const { el } = mounted({
        attributes: { "data-threads-url": "/agent/threads/" },
        prepare: (chat) => {
          chat.conversationStore = new SessionStorageStore("own");
        },
      });
      takeAway(el, "conversationStore");
      const listed = vi.spyOn(globalThis, "fetch");
      await el.conversationStore.listThreads();
      expect(listed.mock.calls.map(([url]) => String(url))).toContain("/agent/threads/");
    },
  ],
];

describe("<ag-ui-chat> fields taken away", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(FIELDS)("%s is read as never set", async (_field, check) => {
    await check();
  });

  it("uploadHandler leaves the chat where it is when its capabilities arrive", async () => {
    let arrive = (_response: Response) => {};
    const held = new Promise<Response>((resolve) => {
      arrive = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => held),
    );
    const el = chat();
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-capabilities-url", "/agent/capabilities/");
    document.body.append(el);
    takeAway(el, "uploadHandler");
    const moved = vi.fn();
    new MutationObserver(moved).observe(document.body, { childList: true });

    arrive(Response.json({ surfaces: ["attachments"] }));
    await el.getCapabilities();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(moved).not.toHaveBeenCalled();
    expect(find(el, ".attach-btn")?.hidden).toBe(true);
  });
});

describe.each([
  [
    "<ag-ui-chat>",
    ELEMENT_TAG,
    { endpoint: "/agent/", "data-tools-url": "https://api.example/tools/" },
  ],
  [
    "<ag-ui-answer>",
    ANSWER_TAG,
    { src: "https://api.example/answers/", skill: "summary", subject: "7", open: "" },
  ],
  [
    "<ag-ui-widget>",
    WIDGET_TAG,
    { "data-widgets-url": "https://api.example/widgets/", "widget-id": "42" },
  ],
] as const)("%s with trustedOrigins taken away", (_name, tag, attributes) => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("asks a foreign origin, and reports it as with none trusted", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response("", { status: 403 }));
    const el = document.createElement(tag) as HTMLElement & {
      headers: Record<string, string>;
    };
    for (const [name, value] of Object.entries(attributes)) {
      el.setAttribute(name, value);
    }
    el.headers = { "X-CSRFToken": "token" };
    takeAway(el, "trustedOrigins");
    document.body.append(el);

    await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(warn.mock.calls.map(([said]) => String(said))).toContainEqual(
      expect.stringContaining("trustedOrigins"),
    );
  });
});
