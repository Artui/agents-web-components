import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { SubAgentPanel } from "../../src/ui/progress/subagent_panel.js";
import { subAgentUpdate } from "../../src/ui/progress/subagent_update.js";
import { ToolCallCard } from "../../src/ui/progress/tool_call_card.js";
import { attachMessageActions } from "../../src/ui/transcript/message_actions.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import connectors from "../fixtures/connectors.json";
import recorded from "../fixtures/connectors_need_connect.json";
import routines from "../fixtures/routines.json";
import {
  asking,
  chat,
  composing,
  drawer,
  type Options,
  type Tokens,
} from "../helpers/chat_controls.js";
import { all, one } from "../helpers/control_looks.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";
import { inkContrast } from "../helpers/ink_contrast.js";
import { taskStep } from "../helpers/task_control_fixture.js";

/**
 * Text at 4.5:1 and marks at 3:1, wherever a chat writes in its accent, its danger or success colour
 * or its muted ink: under every built-in theme with the theme's own colours, and with colours of a
 * host's that do not read as they are.
 */

const TEXT = 4.5;
const MARK = 3;
type Place = readonly [
  name: string,
  selector: string,
  least: number,
  property?: string,
  pseudo?: string,
];

const [LINEAR] = connectors.answers.list.body.connectors;

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

function serve(): void {
  const answer = async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.startsWith("/routines/")) {
      return json({ ...routines.answers.list.body, canDelete: true });
    }
    return url.endsWith("/test/")
      ? json(connectors.answers.changedTest.body)
      : json({ connectors: [LINEAR, { ...LINEAR, id: "2", name: "Off", enabled: false }] });
  };
  vi.stubGlobal("fetch", vi.fn(answer));
}

/** An answered question under two tool cards, with a pressed and a confirmed answer button. */
async function answered(options: Options): Promise<AgUiChat> {
  serve();
  const el = chat(options, {
    endpoint: "/agent/",
    "data-tool-display": "full",
    "data-connectors-url": "/connectors/",
  });
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.custom(recorded.needConnect.name, recorded.needConnect.value);
        emit.text("See [the report](https://example.com/report).");
        emit.runEnd();
      },
    }).agent;
  await el.sendMessage("load");
  await expect.poll(() => all(el, ".message--assistant a").length).toBe(1);
  await expect.poll(() => all(el, ".connect-row-button").length).toBeGreaterThan(0);
  attachMessageActions(one(el, ".message--assistant"), {
    strings: DEFAULT_UI_STRINGS,
    text: () => "",
    onFeedback: () => {},
  });
  const [copy, other] = all(el, ".message-action") as [HTMLElement, HTMLElement];
  copy.classList.add("message-action--confirmed");
  other.setAttribute("aria-pressed", "true");
  for (const status of ["done", "error", "deferred"] as const) {
    const card = new ToolCallCard("create_event", { title: "Design sync" }, "Create event");
    if (status === "deferred") {
      card.mark(status);
    } else {
      card.settle(status, '{"id": 4}');
    }
    one(el, ".messages").append(card.element);
    if (status === "done") {
      (card.element.querySelector(".tool-call-toggle") as HTMLElement).click();
    }
  }
  return el;
}

const ANSWERED: readonly Place[] = [
  ["Connect", ".connect-row-button", TEXT],
  ["answer link", ".message--assistant a", TEXT],
  ["confirmed Copy", ".message-action--confirmed", MARK],
  ["pressed thumb", '.message-action[aria-pressed="true"]', MARK],
  ["tool name", ".tool-call-name", TEXT],
  ["tool Details", ".tool-call-toggle", TEXT],
  ["View raw", ".tool-call-raw-toggle", TEXT],
  ["tool section label", ".tool-call-section-label", TEXT],
];

/** The words a status shows. The themes that hide the word behind a mark show the mark. */
const STATUS_WORDS: readonly Place[] = [
  ["done", '.tool-call[data-status="done"] .tool-call-status', TEXT],
  ["failed", '.tool-call[data-status="error"] .tool-call-status', TEXT],
  ["waiting", '.tool-call[data-status="deferred"] .tool-call-status', TEXT],
];
const STATUS_MARKS: readonly Place[] = [
  ["done mark", '.tool-call[data-status="done"] .tool-call-icon', MARK, "color", "::before"],
  ["failed mark", '.tool-call[data-status="error"] .tool-call-icon', MARK, "color", "::before"],
  ["waiting mark", '.tool-call[data-status="deferred"] .tool-call-icon', MARK, "background-color"],
];

/** A step group whose call waits for the person. */
async function waiting(options: Options): Promise<AgUiChat> {
  const el = chat(options, { endpoint: "/agent/" });
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.toolCall("c1", "create_event", { title: "Design sync" });
        emit.interrupt([{ id: "i1", reason: "tool_call", toolCallId: "c1" } as never]);
      },
    }).agent;
  void el.sendMessage("load");
  await expect.poll(() => all(el, '.tool-group[data-state="waiting"]').length).toBe(1);
  return el;
}

const WAITING: readonly Place[] = [
  ["1 waiting for you", ".tool-group-meta", TEXT],
  ["its dot", ".tool-group-icon", MARK, "background-color"],
];

/** A delegated task that asks a question, with a reply open. */
async function delegated(options: Options): Promise<AgUiChat> {
  const el = chat(options, { endpoint: "/agent/", "data-tool-display": "full" });
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.subAgentStarted("run-0", "loader", "no-card");
        emit.runEnd();
      },
    }).agent;
  await el.sendMessage("load");
  const rules = () => [...((el.shadowRoot as ShadowRoot).adoptedStyleSheets[0]?.cssRules ?? [])];
  await expect
    .poll(() => rules().some((rule) => rule.cssText.includes(".subagent-controls")))
    .toBe(true);
  const panel = new SubAgentPanel(undefined, {
    available: () => true,
    send: async () => ({ ok: true }),
    stop: async () => ({ ok: true }),
  });
  const card = new ToolCallCard("delegate_task", { agent_name: "researcher" });
  card.subagentSlot.append(panel.element);
  one(el, ".messages").append(card.element);
  for (const phase of ["backgrounded", "question"]) {
    panel.report(subAgentUpdate(taskStep("question", phase)) as never);
  }
  one(el, ".subagent-steer").click();
  return el;
}

const DELEGATED: readonly Place[] = [
  ["open Steer", ".subagent-steer", TEXT],
  ["Send", ".subagent-reply-send", TEXT],
  ["task Cancel", ".subagent-cancel", TEXT],
  ["task status", ".subagent-row", TEXT],
];

const COMPOSING: readonly Place[] = [
  ["Stop icon", ".send", MARK],
  ["failed file", ".attachment-chip--error .attachment-chip-name", TEXT],
  ["failed file's size", ".attachment-chip--error .attachment-chip-size", TEXT],
  ["failed file's icon", ".attachment-chip--error .attachment-chip-icon", MARK],
  ["failed file's Remove", ".attachment-chip--error .attachment-chip-remove", MARK],
  ["file size", ".attachment-chip--ready .attachment-chip-size", TEXT],
];

/** A drawer that asks before it deletes. */
async function deleting(options: Options): Promise<AgUiChat> {
  const el = await drawer(options);
  one(el, ".drawer-row-delete").click();
  return el;
}

const DELETING: readonly Place[] = [
  ["New chat", ".drawer-new", TEXT],
  ["Delete?", ".drawer-confirm-label", TEXT],
  ["the Delete that confirms", ".drawer-confirm-yes", TEXT],
  ["drawer time", ".drawer-row-time", TEXT],
  ["drawer preview", ".drawer-row-preview", TEXT],
];

/** The / menu, with a row marked and the way into the editor. */
async function menu(options: Options): Promise<AgUiChat> {
  const skills = [{ name: "sum", title: "Summarize", description: "Shorter", prompt: "Sum" }];
  const el = chat(options, {
    endpoint: "/agent/",
    "data-skills": JSON.stringify(skills),
    "data-slash-commands": "",
    "data-skill-editor-url": "/skills/",
  });
  const input = one(el, ".input") as HTMLTextAreaElement;
  input.value = "/";
  // The menu arrives on its first use, and answers what is typed after that.
  const typed = () => {
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return all(el, ".skill-item--manage").length;
  };
  await expect.poll(typed).toBe(1);
  for (const item of all(el, ".skill-item")) {
    item.setAttribute("aria-selected", "true");
  }
  return el;
}

const MENU: readonly Place[] = [
  ["the marked row's note", ".skill-item-desc", TEXT],
  ["the marked skill", ".skill-item-token", TEXT],
  ["Manage skills", ".skill-item--manage", TEXT],
];

/** The connectors, one of them switched off. */
async function listed(options: Options): Promise<AgUiChat> {
  serve();
  const el = chat(options, { "data-connectors-url": "/connectors/" });
  el.openConnectors();
  await expect.poll(() => all(el, ".skill-row--off").length).toBe(1);
  return el;
}

const LISTED: readonly Place[] = [
  ["switched-off name", ".skill-row--off .skill-row-name", TEXT],
  ["switched-off description", ".skill-row--off .skill-row-desc", TEXT],
];

/** A connector whose tools changed, one of them switched off. */
async function tools(options: Options): Promise<AgUiChat> {
  const el = await listed(options);
  one(el, ".skill-row-open").click();
  await expect.poll(() => all(el, ".connector-tool--off").length).toBeGreaterThan(0);
  return el;
}

const TOOLS: readonly Place[] = [
  ["switched-off tool", ".connector-tool--off .connector-tool-name", TEXT],
  ["its description", ".connector-tool--off small", TEXT],
  ["changed tag", '.connector-tool[data-status="changed"] .connector-tag', TEXT],
  ["removed tag", ".connector-tool--removed .connector-tag", TEXT],
];

/** A list of routines, one of them asking before it deletes. */
async function scheduled(options: Options): Promise<AgUiChat> {
  serve();
  const el = chat(options, { "data-routines-url": "/routines/" });
  el.openRoutines();
  await expect.poll(() => all(el, ".routine-row").length).toBeGreaterThan(0);
  one(el, "[part~='routine-delete']").click();
  return el;
}

const SCHEDULED: readonly Place[] = [["routine Delete", ".skill-editor-btn--danger", TEXT]];

/** The form of a routine that may call a destructive tool. */
async function planned(options: Options): Promise<AgUiChat> {
  const el = await scheduled(options);
  one(el, ".routine-row:nth-child(2) .skill-row-open").click();
  await expect.poll(() => all(el, ".routine-destructive").length).toBeGreaterThan(0);
  return el;
}

const PLANNED: readonly Place[] = [["Destructive", ".routine-destructive", TEXT]];

const QUESTION: readonly Place[] = [
  ["field label", ".tool-call-field-label", TEXT],
  ["View raw on a question", ".tool-call-raw-toggle", TEXT],
];
/** An approval with its fields open. */
function editing(options: Options): AgUiChat {
  const el = asking("approval", options);
  one(el, ".approval-mode--fields").click();
  return el;
}

const APPROVAL: readonly Place[] = [["approval field label", ".approval-field-label", TEXT]];
const HEADER: readonly Place[] = [
  ["header text", ".header-title", TEXT],
  ["header icon", ".header-btn", MARK],
];

const FIXTURES: Readonly<
  Record<string, readonly [(options: Options) => AgUiChat | Promise<AgUiChat>, readonly Place[]]>
> = {
  "an answer and its tool cards": [answered, ANSWERED],
  "a step group that waits": [waiting, WAITING],
  "a task that asks": [delegated, DELEGATED],
  "the composer mid-run": [composing, COMPOSING],
  "the history drawer": [deleting, DELETING],
  "the / menu": [menu, MENU],
  "the connectors": [listed, LISTED],
  "a connector's tools": [tools, TOOLS],
  "the routines": [scheduled, SCHEDULED],
  "a routine's form": [planned, PLANNED],
  "a confirmation": [(options) => asking("confirm", options), QUESTION],
  "an approval": [editing, APPROVAL],
  "the header": [(options) => chat(options), HEADER],
};

const THEMES = [
  "",
  "dark",
  "soft",
  "soft dark",
  "ledger",
  "ledger dark",
  "classic",
  "classic dark",
  "code",
] as const;

const isDark = (theme: string): boolean => theme.includes("dark") || theme === "code";
/** The scheme's opposite of what reads: pale on the light panel, and deep on the dark one. */
const PALE: Tokens = {
  "--ag-ui-accent": "#79aec8",
  "--ag-ui-danger": "#ff8a80",
  "--ag-ui-success": "#86efac",
};
const DEEP: Tokens = {
  "--ag-ui-accent": "#1e3a5f",
  "--ag-ui-danger": "#7f1d1d",
  "--ag-ui-success": "#14532d",
};

/** What reads worse than it has to, with how it reads. */
function tooFaint(el: HTMLElement, places: readonly Place[]): Record<string, number> {
  for (const each of (el.shadowRoot as ShadowRoot).getAnimations()) {
    if (each instanceof CSSTransition) {
      each.finish();
    }
  }
  const found = places.flatMap(([name, selector, least, property, pseudo]) => {
    const drawn = all(el, selector);
    expect(drawn.length, name).toBeGreaterThan(0);
    const ratio = Math.min(...drawn.map((each) => inkContrast(each, property, pseudo)));
    return ratio < least ? [[name, Math.round(ratio * 100) / 100] as const] : [];
  });
  return Object.fromEntries(found);
}

beforeAll(() => {
  defineChat();
  defineConnectors();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe.each(THEMES)("what a chat writes in its colours under theme '%s'", (theme) => {
  for (const [what, [mount, places]] of Object.entries(FIXTURES)) {
    it(`reads in ${what}, with the theme's own colours`, async () => {
      expect(tooFaint(await mount({ theme }), places)).toEqual({});
    });

    it(`reads in ${what}, with a host's colours`, async () => {
      const el = await mount({ theme, tokens: isDark(theme) ? DEEP : PALE });
      // The question's filled Delete is white on the host's danger colour, as the host chose.
      const asked = places.filter(([name]) => name !== "the Delete that confirms");
      expect(tooFaint(el, asked)).toEqual({});
    });
  }

  it("reads in a tool card's status, as a word or as a mark", async () => {
    for (const tokens of [{}, isDark(theme) ? DEEP : PALE]) {
      const el = await answered({ theme, tokens });
      const worded = theme.startsWith("classic") || theme === "code";
      const marks = worded ? STATUS_MARKS : STATUS_MARKS.map((each) => each.slice(0, 4) as never);
      expect(tooFaint(el, [...(worded ? STATUS_WORDS : []), ...marks])).toEqual({});
    }
  });
});
