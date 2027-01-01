import { expect, vi } from "vitest";
import { registerA2ui } from "../../src/a2ui.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { AgUiInbox } from "../../src/inbox.js";
import type { AgUiThreads } from "../../src/threads/ag_ui_threads.js";
import type { AgUiWidget } from "../../src/widget.js";
import { chat, type Tokens } from "./chat_controls.js";
import { all, one } from "./control_looks.js";
import { EXPORT_CATALOG, EXPORT_URL } from "./export_widget.js";
import { makeFakeAgent } from "./fake_agent.js";
import { inbox, savedWidget, standaloneFetch, threads } from "./standalone_controls.js";

/** The elements beside the chat, in the states that write in a host's accent or danger colour. */

export interface Scheme {
  readonly scheme: "light" | "dark";
  readonly accent?: string;
  readonly danger?: string;
}

const refused = async (): Promise<Response> => new Response("{}", { status: 500 });

/** The host's colours as tokens, on a page of that scheme. */
function tokensOn({ scheme, accent, danger }: Scheme): Tokens {
  document.documentElement.style.colorScheme = scheme;
  return {
    background: "light-dark(#ffffff, #161618)",
    ...(accent === undefined ? {} : { "--ag-ui-accent": accent }),
    ...(danger === undefined ? {} : { "--ag-ui-danger": danger }),
  };
}

/** Three conversations: one whose run goes on, one that failed and one not read yet. */
export async function markedThreads(scheme: Scheme): Promise<AgUiThreads> {
  return await threads({
    width: 320,
    tokens: tokensOn(scheme),
    marks: [{ status: "running" }, { status: "failed" }, { unread: true }],
  });
}

/** A conversation whose answer the server refused, and one that waits on a destructive call. */
export async function failedInbox(scheme: Scheme): Promise<AgUiInbox> {
  vi.stubGlobal("fetch", refused);
  const element = await inbox({ width: 320, tokens: tokensOn(scheme), destructive: true });
  one(element, ".action.approve").click();
  await expect.poll(() => all(element, ".answer-error").length).toBe(1);
  return element;
}

/** A widget that asks for consent, and whose refresh and delete the server refused. */
export async function failedWidget(scheme: Scheme): Promise<AgUiWidget> {
  vi.stubGlobal("fetch", standaloneFetch);
  const card = await savedWidget({ width: 420, tokens: tokensOn(scheme) });
  one(card, "[part~='a2ui-button-control']").click();
  await expect.poll(() => all(card, ".tool-call-raw-toggle").length).toBe(1);
  vi.stubGlobal("fetch", refused);
  one(card, ".frame-button.delete").click();
  one(card, ".delete-agree").click();
  await expect.poll(() => all(card, ".question-status[data-failed]").length).toBe(1);
  one(card, "[part~='refresh']").click();
  await expect.poll(() => all(card, ".messages[data-failed] .status").length).toBe(1);
  return card;
}

/** A surface with a field its check refuses, and its Save form with no title. */
export async function failedSurface(scheme: Scheme): Promise<AgUiChat> {
  vi.stubGlobal("fetch", standaloneFetch);
  defineChat();
  const { background: _, ...tokens } = tokensOn(scheme);
  const el = chat(
    { theme: scheme.scheme, tokens },
    { endpoint: "/agent/", "data-widgets-url": EXPORT_URL },
  );
  const components = [
    {
      id: "root",
      component: "TextField",
      label: "Email",
      value: { "@path": "/email" },
      "@checks": [
        {
          condition: { "@call": "required", args: { value: { "@path": "/email" } } },
          message: "Enter an email address.",
        },
      ],
    },
  ];
  const { catalogId } = EXPORT_CATALOG;
  const createSurface = { surfaceId: "s1", catalogId, components, dataModel: { email: "" } };
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.activity("a2ui-surface", { a2ui_operations: [{ version: "1.0", createSurface }] });
        emit.runEnd();
      },
    }).agent;
  registerA2ui(el, { catalog: EXPORT_CATALOG });
  await el.sendMessage("draw it");
  await expect.poll(() => all(el, "[part~='a2ui-save-button']").length).toBe(1);
  one(el, "[part~='a2ui-save-button']").click();
  await expect.poll(() => all(el, "[part~='a2ui-save-input']").length).toBe(1);
  (one(el, "[part~='a2ui-save-input']") as HTMLInputElement).value = "";
  one(el, "[part~='a2ui-save-submit']").click();
  // A check says nothing until its field has been left.
  one(el, "[part~='a2ui-text-field-input']").dispatchEvent(new FocusEvent("blur"));
  return el;
}
