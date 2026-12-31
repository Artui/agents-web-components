/**
 * A question whose run is stopped while it is open: nobody answered it.
 *
 * The card, the request that follows and the card a reload draws have to say the same, over
 * the real `HttpAgent` and the store the browser keeps.
 */

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { type Filling, mountFilling, settle, shadow } from "./helpers/filling_chat.js";
import { reloaded } from "./helpers/reloaded_chat.js";
import { pageCall, type Round, says } from "./helpers/scripted_rounds.js";

const NOT_FINISHED =
  "Not finished: the run ended or moved on before this tool call returned a result.";

const round: Round = (at) => (at === 0 ? pageCall("q1", "ask_user") : says("Go on."));

const prepare = (el: AgUiChat): void => {
  el.askUser = true;
};

beforeAll(defineChat);

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function asked(also: (el: AgUiChat) => void = () => {}): Promise<Filling> {
  const chat = mountFilling(round, {}, (el) => {
    prepare(el);
    also(el);
  });
  void chat.el.sendMessage("Ask me");
  await vi.waitFor(() => expect(chat.el.asking).toBe(true));
  return chat;
}

/** How the call's card says it ended: its status, and its result where there is one. */
function ended(el: AgUiChat): (string | null | undefined)[] {
  const card = shadow(el).querySelector(".tool-call");
  return [card?.getAttribute("data-status"), card?.querySelector(".tool-call-result")?.textContent];
}

/** The results the last request carried, with how each says it ended. */
function sent({ asked: requests }: Filling): unknown[] {
  return (requests.at(-1)?.input.messages ?? []).flatMap((message) =>
    message.role === "tool"
      ? [[message.content, (message as { metadata?: unknown }).metadata]]
      : [],
  );
}

describe("a question whose run is stopped", () => {
  it("is not finished on its card, and in the next request", async () => {
    const chat = await asked();
    await chat.el.stop();
    await settle();
    expect(ended(chat.el)).toEqual(["interrupted", NOT_FINISHED]);

    await chat.el.sendMessage("Never mind");
    await settle();
    expect(sent(chat)).toEqual([[NOT_FINISHED, { outcome: "interrupted" }]]);
  });

  it("is the same after a reload, on the card and in the next request", async () => {
    const chat = await asked();
    await chat.el.stop();
    await settle();

    const next = await reloaded(chat, () => says("Go on."), {}, undefined, prepare);
    expect(ended(next.el)).toEqual(["interrupted", NOT_FINISHED]);
    await next.el.sendMessage("Never mind");
    await settle();
    expect(sent(next)).toEqual([[NOT_FINISHED, { outcome: "interrupted" }]]);
  });

  it("keeps an answer given just before the Stop", async () => {
    const chat = await asked();
    const input = shadow(chat.el).querySelector(".question-input") as HTMLInputElement;
    input.value = "Friday";
    input.dispatchEvent(new Event("input"));
    shadow(chat.el).querySelector<HTMLButtonElement>(".question-btn")?.click();
    await chat.el.stop();
    await settle();
    expect(ended(chat.el)).toEqual(["done", '"Friday"']);
  });
});

it("a page tool that returns an empty text after a stopped question is done", async () => {
  const rounds = [pageCall("q1", "ask_user"), pageCall("b1", "blank")];
  const chat = mountFilling(
    (at) => rounds[at] ?? says("Go on."),
    {},
    (el) => {
      prepare(el);
      el.registerTool({
        name: "blank",
        description: "Return an empty text",
        parameters: { type: "object" },
        handler: () => "",
      });
    },
  );
  void chat.el.sendMessage("Ask me");
  await vi.waitFor(() => expect(chat.el.asking).toBe(true));
  await chat.el.stop();
  await chat.el.sendMessage("Go blank");
  await settle();
  const card = shadow(chat.el).querySelector('[data-tool-name="blank"]');
  expect(card?.getAttribute("data-status")).toBe("done");
  expect(sent(chat).at(-1)).toEqual(['""', undefined]);
});

it("a host's own card that answers with nothing is still an answer", async () => {
  let answer: (value: string) => void = () => {};
  const chat = await asked((el) => {
    el.askUserRenderer = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
  });
  answer("");
  await settle();
  expect(ended(chat.el)).toEqual(["done", '""']);
  expect(sent(chat)).toEqual([['""', undefined]]);
});
