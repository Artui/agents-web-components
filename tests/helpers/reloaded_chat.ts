/** A chat whose page is loaded again: the same tab, over the browser's store or a server's. */

import type { Message } from "@ag-ui/core";
import { vi } from "vitest";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { type Filling, mountFilling, settle, shadow } from "./filling_chat.js";
import type { Asked, Round } from "./scripted_rounds.js";

/** What a server lists and holds, as `data-threads-url` answers. */
export interface Held {
  readonly messages: readonly Message[];
  readonly rows?: readonly object[];
}

export const LIMIT = { "data-max-tool-rounds": "3" };
export const SERVED = { ...LIMIT, "data-threads-url": "/threads/" };

/** Answer the thread routes from `held`; every other request goes on as it did. */
export function serve(held: Held): void {
  const played = globalThis.fetch;
  vi.stubGlobal("fetch", ((input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (!path.includes("/threads/") || (init?.method ?? "GET") !== "GET") {
      return played(input, init);
    }
    return Promise.resolve(
      Response.json(
        path.endsWith("/threads/") ? { threads: held.rows ?? [] } : { messages: held.messages },
      ),
    );
  }) as typeof globalThis.fetch);
}

/** `asked` as a server holds it once it answered with `added`: no result it was not sent. */
export function held(asked: readonly Asked[], ...added: readonly Message[]): Held {
  return { messages: [...(asked.at(-1) as Asked).input.messages, ...added] };
}

/** The assistant's turn that makes the call `id`. */
export function calls(id: string, message = `asks-${id}`, name = "fill_field"): Message {
  return {
    id: message,
    role: "assistant",
    content: "",
    toolCalls: [{ id, type: "function", function: { name, arguments: "{}" } }],
  };
}

/** Load the page of `chat` again: a new element in the same tab, over what `server` holds. */
export async function reloaded(
  chat: { readonly el: AgUiChat },
  round: Round,
  attributes: Readonly<Record<string, string>> = LIMIT,
  server?: Held,
  prepare: (el: AgUiChat) => void = () => {},
): Promise<Filling> {
  chat.el.remove();
  await settle();
  const next = mountFilling(round, attributes, (el) => {
    if (server !== undefined) {
      serve(server);
    }
    prepare(el);
  });
  await settle();
  return next;
}

export async function filledToTheLimit(
  round: Round,
  attributes: Readonly<Record<string, string>> = LIMIT,
  prepare?: (el: AgUiChat) => void,
): Promise<Filling> {
  const chat = mountFilling(round, attributes, prepare);
  await chat.el.sendMessage("Fill the form.");
  await settle();
  return chat;
}

export function continues(el: AgUiChat): HTMLButtonElement[] {
  return [...shadow(el).querySelectorAll("button")].filter(
    ({ textContent }) => textContent === "Continue",
  );
}

export async function press(el: AgUiChat): Promise<void> {
  const [button] = continues(el);
  if (button === undefined) {
    throw new Error("expected Continue");
  }
  button.click();
  await settle();
}

export const statuses = (el: AgUiChat): (string | null)[] =>
  [...shadow(el).querySelectorAll(".tool-call")].map((card) => card.getAttribute("data-status"));

export const retries = (el: AgUiChat): number =>
  shadow(el).querySelectorAll(".message-action--retry").length;

/** The records this tab keeps of runs to go on from. */
export const records = (): string[] =>
  Object.keys({ ...sessionStorage }).filter((key) => key.includes(":continue:"));
