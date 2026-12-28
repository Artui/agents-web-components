import { expect } from "vitest";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTORS_TAG, ELEMENT_TAG, ROUTINES_TAG, SKILLS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { type AgUiInbox, defineInbox, INBOX_TAG, type InboxProvider } from "../../src/inbox.js";
import { defineRoutines } from "../../src/routines/define_routines.js";
import { defineSkills } from "../../src/skills/define_skills.js";
import connectors from "../fixtures/connectors.json";
import routines from "../fixtures/routines.json";
import skills from "../fixtures/skill_editor.json";
import { chat, type Options } from "./chat_controls.js";
import { all, one } from "./control_looks.js";
import { makeFakeAgent } from "./fake_agent.js";
import { MentionsServer } from "./mentions_server.js";
import { standaloneFetch } from "./standalone_controls.js";

/**
 * The places a forced-colours test looks at that no other helper draws: the editors, a chat's
 * action row and the inbox's badge. `placesFetch` answers for them and for `standaloneFetch`'s.
 */

const EDITORS = {
  skills: { tag: SKILLS_TAG, attribute: "data-skill-editor-url", define: defineSkills },
  routines: { tag: ROUTINES_TAG, attribute: "data-routines-url", define: defineRoutines },
  connectors: { tag: CONNECTORS_TAG, attribute: "data-connectors-url", define: defineConnectors },
} as const;
export type Editor = keyof typeof EDITORS;
export type Where = "chat" | "standalone";

/** The capabilities document that cannot be read. */
const UNREAD = "/unread/";

/** The states a call's card can be in. */
const STEPS = ["done", "error", "declined", "interrupted", "deferred", "pending"] as const;

const [LINEAR] = connectors.answers.list.body.connectors;

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

/** What the page's server answers, for every place a forced-colours test draws. */
export async function placesFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const url = String(input);
  if (url === UNREAD) {
    return new Response("down", { status: 503 });
  }
  if (url.startsWith("/skills/")) {
    return json(skills.answers.placingList.body);
  }
  if (url.startsWith("/routines/")) {
    return url.endsWith("/runs/")
      ? json(routines.answers.runsFinished.body)
      : json({ ...routines.answers.list.body, canDelete: true });
  }
  if (url.startsWith("/connectors/")) {
    return url.endsWith("/test/")
      ? json(connectors.answers.changedTest.body)
      : json({ connectors: [LINEAR, { ...LINEAR, id: "2", name: "Off", enabled: false }] });
  }
  return url.startsWith("/agent/mentions/")
    ? new MentionsServer().fetch(input, init)
    : standaloneFetch(input, init);
}

/** An editor's list, drawn by the chat or by its own element. */
export async function editor(
  name: Editor,
  { theme = "", tokens = {}, width = 420 }: Options = {},
  where: Where = "standalone",
): Promise<HTMLElement> {
  const { tag, attribute, define } = EDITORS[name];
  define();
  const el = document.createElement(where === "chat" ? ELEMENT_TAG : tag);
  el.setAttribute(attribute, `/${name}/`);
  el.setAttribute("placement", "embedded");
  el.setAttribute("theme", theme);
  el.style.cssText = `width: ${width}px; height: 640px`;
  for (const [token, value] of Object.entries(tokens)) {
    el.style.setProperty(token, value);
  }
  document.body.append(el);
  if (where === "chat") {
    const owner = el as AgUiChat;
    ({
      skills: () => owner.openSkillEditor(),
      routines: () => owner.openRoutines(),
      connectors: () => owner.openConnectors(),
    })[name]();
  }
  await expect.poll(() => all(el, ".skill-row").length).toBeGreaterThan(1);
  return el;
}

/** A routine's form, on some days of the week. */
export async function routineForm(options: Options = {}, where?: Where): Promise<HTMLElement> {
  const el = await editor("routines", options, where);
  one(el, ".skill-row-open").click();
  await expect.poll(() => all(el, ".routine-form").length).toBe(1);
  for (const radio of all(el, ".routine-kinds input") as HTMLInputElement[]) {
    if (all(el, ".routine-day").length === 0) {
      radio.click();
    }
  }
  await expect.poll(() => all(el, ".routine-day").length).toBe(7);
  const boxes = all(el, ".routine-day").map((day) => day.querySelector("input"));
  for (const [index, box] of boxes.entries()) {
    if (box?.checked !== index < 2) {
      box?.click();
    }
  }
  return el;
}

/** A connector's tools, each with its Ask or Always allow. */
export async function connectorTools(options: Options = {}, where?: Where): Promise<HTMLElement> {
  const el = await editor("connectors", options, where);
  one(el, ".skill-row-open").click();
  await expect.poll(() => all(el, ".connector-seg").length).toBeGreaterThan(0);
  return el;
}

/** A connector's screen, with the question its Remove asks open. */
export async function connectorRemove(options: Options = {}, where?: Where): Promise<HTMLElement> {
  const el = await connectorTools(options, where);
  one(el, "[part~='connector-remove']").click();
  await expect.poll(() => all(el, "[part~='connector-remove-question']").length).toBe(1);
  return el;
}

/** A chat with one answer under which the first thumb is pressed. */
export async function thumbs(options: Options = {}): Promise<AgUiChat> {
  const el = chat(options, { endpoint: "/agent/", "data-message-actions": "copy,feedback" });
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.text("Two invoices are open.");
        emit.textEnd("Two invoices are open.");
        emit.runEnd();
      },
    }).agent;
  void el.sendMessage("What is open?");
  await expect.poll(() => all(el, ".message-action[aria-pressed]").length).toBe(2);
  one(el, ".message-action[aria-pressed]").click();
  await expect.poll(() => all(el, '.message-action[aria-pressed="true"]').length).toBe(1);
  return el;
}

/** A run's folded calls, opened: one card in each state a call can be in. */
export async function steps(options: Options = {}): Promise<AgUiChat> {
  const el = chat(options, { endpoint: "/agent/" });
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        for (const status of STEPS) {
          emit.toolCall(status, `read_${status}`, { status });
          emit.toolResult(status, "ok");
        }
        emit.runEnd();
      },
    }).agent;
  void el.sendMessage("Read them all");
  const root = el.shadowRoot as ShadowRoot;
  await expect.poll(() => root.querySelectorAll('[data-status="done"]').length).toBe(STEPS.length);
  one(el, ".tool-group-head").click();
  for (const [index, card] of [...root.querySelectorAll(".tool-call")].entries()) {
    card.setAttribute("data-status", STEPS[index] as string);
  }
  return el;
}

/** The menu over the composer, open on three rows with the first one active. */
export async function menu(kind: "skills" | "mentions", options: Options = {}): Promise<AgUiChat> {
  const row = (name: string) => ({ name, title: name, description: "About it", prompt: name });
  const el = chat(options, {
    endpoint: "/agent/",
    "data-slash-commands": "",
    "data-skills": JSON.stringify(["report", "summary", "review"].map(row)),
    "data-mentions-url": "/agent/mentions/",
  });
  const input = one(el, ".input") as HTMLTextAreaElement;
  const rows = () => all(el, ".skill-item").length;
  // Typed again while the triggers are on their way, and not once the rows are there: that searches anew.
  const type = () => {
    if (rows() === 3) {
      return 3;
    }
    input.value = kind === "skills" ? "/" : "@";
    input.setSelectionRange(1, 1);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return rows();
  };
  await expect.poll(type, { interval: 400, timeout: 5000 }).toBe(3);
  return el;
}

/** An editor whose chat could not read what the server offers, with its Try again. */
export async function unread(name: Editor, options: Options = {}): Promise<HTMLElement> {
  const { tag, attribute, define } = EDITORS[name];
  define();
  const owner = chat(options, { [attribute]: `/${name}/`, "data-capabilities-url": UNREAD });
  owner.id = "unread";
  owner.style.display = "none";
  const el = document.createElement(tag);
  el.setAttribute("for", owner.id);
  el.setAttribute("theme", options.theme ?? "");
  el.style.width = `${options.width ?? 420}px`;
  document.body.append(el);
  await expect.poll(() => all(el, ".editor-retry").length).toBe(1);
  return el;
}

/** The inbox as a badge in a page's bar, with one conversation that waits. */
export async function badge(theme = ""): Promise<AgUiInbox> {
  defineInbox();
  const provider = document.createElement("div") as unknown as InboxProvider;
  const waiting = {
    threadId: "a",
    runId: "run-a",
    agentId: "board",
    title: "Archive the old board",
    updatedAt: 1,
    preview: "",
    status: "waiting",
    interrupts: [{ id: "int-a", reason: "tool_call", message: "Archive the board?" }],
  };
  Object.assign(provider, {
    inbox: [waiting],
    agents: [{ id: "board", name: "Board", endpoint: "/agents/board/" }],
    openThread: () => Promise.resolve(),
  });
  const element = document.createElement(INBOX_TAG) as AgUiInbox;
  element.setAttribute("theme", theme);
  document.body.append(element);
  element.provider = provider;
  await expect.poll(() => all(element, ".count").length).toBe(1);
  return element;
}
