import { expect } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { viewConsent } from "../../src/mcp_apps/view_consent.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../../src/ui/interrupts/confirmation_card.js";
import { requestQuestion } from "../../src/ui/interrupts/question_card.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { all, one } from "./control_looks.js";
import { makeFakeAgent } from "./fake_agent.js";

/** Chats that show the controls whose looks and sizes a browser test reads. */

export type Tokens = Readonly<Record<string, string>>;
export interface Options {
  readonly theme?: string;
  readonly tokens?: Tokens;
  readonly width?: number;
}

/** A store of two conversations, neither of which holds a message. */
export const store: ClientConversationStore = {
  threadId: () => "t0",
  setActiveThread: () => {},
  loadMessages: () => Promise.resolve(null),
  saveMessages: () => {},
  loadCheckpoint: () => null,
  saveCheckpoint: () => {},
  clear: () => {},
  listThreads: () =>
    Promise.resolve([
      { threadId: "t0", title: "Standup", updatedAt: 1, preview: "Notes" },
      { threadId: "t1", title: "Budget", updatedAt: 1, preview: "Figures" },
    ]),
  renameThread: () => {},
};

export function chat(
  { theme = "", tokens = {}, width = 375 }: Options,
  set: Tokens = {},
  own: Partial<Pick<AgUiChat, "uploadHandler" | "conversationStore">> = {},
): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({ placement: "embedded", theme, ...set })) {
    el.setAttribute(name, value);
  }
  el.style.cssText = `width: ${width}px; height: 700px`;
  for (const [name, value] of Object.entries(tokens)) {
    el.style.setProperty(name, value);
  }
  Object.assign(el, { conversationStore: store, ...own });
  document.body.append(el);
  return el;
}

/** A card that asks for a decision, drawn in a chat's transcript. */
export function asking(
  kind: "approval" | "confirm" | "consent" | "question",
  options: Options = {},
): AgUiChat {
  const el = chat(options);
  const list = one(el, ".messages");
  if (kind === "approval") {
    const args = { room: "oak", day: "2026-08-14" };
    const shown = { arguments: new Map([["room", { title: "Room" }]]) };
    const request = { message: "Book it?", toolName: "book_room", args };
    void requestApproval(list, request, { onEdit: () => {}, display: shown });
  } else if (kind === "confirm") {
    const request = { toolName: "delete_rows", args: { count: 12 } };
    void requestConfirmation(list, request, { onAlwaysAllow: () => {} });
  } else if (kind === "consent") {
    const consent = viewConsent(
      list,
      () => DEFAULT_UI_STRINGS,
      () => "en",
    );
    void consent.ask({ method: "tools/call", name: "delete_rows", arguments: { count: 12 } });
  } else {
    void requestQuestion(list, { question: "Which?", options: ["One", "Two"] });
  }
  return el;
}

/** The history drawer, open on two conversations. */
export async function drawer(options: Options = {}, set: Tokens = {}): Promise<AgUiChat> {
  const el = chat(options, set);
  el.openThreads();
  await expect.poll(() => all(el, ".drawer-row").length).toBe(2);
  return el;
}

/** A chat mid-run, with two messages queued and two files attached, one of them refused. */
export async function composing(options: Options = {}): Promise<AgUiChat> {
  const uploadHandler = ({ name, type, size }: File) =>
    name === "bad.csv"
      ? Promise.reject(new Error("refused"))
      : Promise.resolve({ id: name, name, mime: type, size });
  const el = chat(options, { endpoint: "/agent/" }, { uploadHandler });
  el.agentFactory = () =>
    makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        await new Promise(() => {});
      },
    }).agent;
  const input = one(el, ".input") as HTMLTextAreaElement;
  for (const text of ["first", "and the totals", "and the dates"]) {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  }
  await expect.poll(() => all(el, ".queued-chip").length).toBe(2);
  const root = el.shadowRoot as ShadowRoot;
  await expect.poll(() => root.querySelector(".attachment-tray")).not.toBeNull();
  const picker = root.querySelector(".attach-input") as HTMLInputElement;
  const files = new DataTransfer();
  files.items.add(new File(["a,b"], "good.csv", { type: "text/csv" }));
  files.items.add(new File(["a,b"], "bad.csv", { type: "text/csv" }));
  picker.files = files.files;
  picker.dispatchEvent(new Event("change", { bubbles: true }));
  await expect.poll(() => all(el, ".attachment-chip--error").length).toBe(1);
  await expect.poll(() => all(el, ".attachment-chip--ready").length).toBe(1);
  return el;
}
