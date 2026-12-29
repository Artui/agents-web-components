/**
 * A link in an answer, clicked in a real engine: the markdown that draws it is
 * sanitised only here, and only a trusted click carries the modifier keys the
 * browser itself decides on. A window listener runs after the element's own,
 * reads whether the click was cancelled, and then cancels it so no tab opens.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { type AgUiAnswer, ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import recorded from "../fixtures/answers.json";

const TEXT = "See [order 42](/orders/42) for the details.";

interface Seen {
  /** Each `ag-ui-link` detail, in order. */
  readonly links: unknown[];
  /** Whether each click had been cancelled by the time it reached the window. */
  readonly prevented: boolean[];
}

let seen: Seen;
let stop: AbortController;

beforeEach(() => {
  seen = { links: [], prevented: [] };
  stop = new AbortController();
  const signal = stop.signal;
  for (const type of ["click", "auxclick"]) {
    window.addEventListener(
      type,
      (event) => {
        if (type === "click") {
          seen.prevented.push(event.defaultPrevented);
        }
        event.preventDefault();
      },
      { signal },
    );
  }
});

afterEach(() => {
  stop.abort();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** Record every `ag-ui-link`, cancelling it when `cancel` says so. */
function listen(cancel: boolean): void {
  document.addEventListener(
    "ag-ui-link",
    (event) => {
      seen.links.push((event as CustomEvent).detail);
      if (cancel) {
        event.preventDefault();
      }
    },
    { signal: stop.signal },
  );
}

async function mountChat(footer?: () => Node): Promise<AgUiChat> {
  defineChat();
  const messages = [
    { id: "u1", role: "user", content: "where is it?" },
    { id: "m1", role: "assistant", content: TEXT },
  ] as unknown as readonly Message[];
  const store: ClientConversationStore = {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(messages),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
  };
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.conversationStore = store;
  if (footer !== undefined) {
    el.renderMessageFooter = footer;
  }
  document.body.append(el);
  await vi.waitFor(() => expect(chatLink(el)).not.toBeNull());
  return el;
}

function chatLink(el: AgUiChat): HTMLAnchorElement | null {
  return el.shadowRoot?.querySelector(".message--assistant a") ?? null;
}

async function mountAnswer(): Promise<AgUiAnswer> {
  defineAnswer();
  const body = { ...JSON.parse(recorded.getDone.body), text: TEXT };
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status: recorded.getDone.status,
          headers: { "Content-Type": recorded.getDone.content_type },
        }),
    ),
  );
  const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
  element.setAttribute("src", "/answers/");
  element.setAttribute("skill", "explain-event");
  element.setAttribute("subject", "42");
  document.body.append(element);
  answerPart(element, "trigger").click();
  await vi.waitFor(() => expect(element.state).toBe("done"));
  // The trigger's own click reached the window too.
  seen.prevented.length = 0;
  return element;
}

function answerPart(element: AgUiAnswer, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
}

function answerLink(element: AgUiAnswer): HTMLAnchorElement {
  return answerPart(element, "body").querySelector("a") as HTMLAnchorElement;
}

/** A click dispatched as the browser would, with the given buttons and keys. */
function click(target: Element, init: MouseEventInit): void {
  target.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, ...init }),
  );
}

const EXPECTED_HREF = new URL("/orders/42", location.href).href;

describe("a link in a chat answer", () => {
  it("fires ag-ui-link with its href and message, and a cancel keeps the browser off it", async () => {
    listen(true);
    const el = await mountChat();

    await userEvent.click(chatLink(el) as HTMLAnchorElement);

    expect(seen.links).toEqual([{ href: EXPECTED_HREF, messageId: "m1" }]);
    expect(seen.prevented).toEqual([true]);
  });

  it("is followed as before when nobody cancels", async () => {
    listen(false);
    const el = await mountChat();

    await userEvent.click(chatLink(el) as HTMLAnchorElement);

    expect(seen.links).toHaveLength(1);
    expect(seen.prevented).toEqual([false]);
    expect(chatLink(el)?.target).toBe("_blank");
  });

  // Synthetic, so every key is one: a trusted Control-click is a context menu on macOS.
  it("names no message for an answer that has no id, as a host's appended one", async () => {
    listen(true);
    const el = await mountChat();
    const bubble = el.appendMessage("assistant", "[elsewhere](/orders/7)");

    await userEvent.click(bubble.querySelector("a") as HTMLAnchorElement);

    const href = new URL("/orders/7", location.href).href;
    expect(seen.links).toEqual([{ href, messageId: null }]);
    expect(seen.prevented).toEqual([true]);
  });

  it("leaves a link the host drew in a footer to the host", async () => {
    listen(true);
    const el = await mountChat(() => {
      const own = document.createElement("a");
      own.href = "#host";
      own.className = "host-link";
      own.textContent = "host link";
      return own;
    });
    const own = el.shadowRoot?.querySelector(".host-link") as HTMLAnchorElement;

    await userEvent.click(own);

    expect(seen.links).toEqual([]);
    expect(seen.prevented).toEqual([false]);
  });

  it.each([["ctrlKey"], ["metaKey"], ["shiftKey"], ["altKey"]] as const)(
    "fires nothing on a click with %s held, and leaves it to the browser",
    async (key) => {
      listen(true);
      const el = await mountChat();

      click(chatLink(el) as HTMLAnchorElement, { [key]: true });

      expect(seen.links).toEqual([]);
      expect(seen.prevented).toEqual([false]);
    },
  );

  it("fires nothing on a trusted Shift-click", async () => {
    listen(true);
    const el = await mountChat();

    await userEvent.click(chatLink(el) as HTMLAnchorElement, { modifiers: ["Shift"] });

    expect(seen.links).toEqual([]);
    expect(seen.prevented).toEqual([false]);
  });

  it("fires nothing on a middle or a right button's click", async () => {
    listen(true);
    const el = await mountChat();
    const link = chatLink(el) as HTMLAnchorElement;

    await userEvent.click(link, { button: "middle" });
    for (const button of [1, 2]) {
      click(link, { button });
    }

    expect(seen.links).toEqual([]);
    expect(seen.prevented).toEqual([false, false]);
  });
});

describe("a link in an <ag-ui-answer>", () => {
  it("fires ag-ui-link with its href and message, and a cancel keeps the browser off it", async () => {
    listen(true);
    const element = await mountAnswer();

    await userEvent.click(answerLink(element));

    const messageId = JSON.parse(recorded.getDone.body).message_id;
    expect(seen.links).toEqual([{ href: EXPECTED_HREF, messageId }]);
    expect(seen.prevented).toEqual([true]);
  });

  it("names the message the stream wrote, for an answer streamed just now", async () => {
    listen(true);
    defineAnswer();
    const reply = (captured: typeof recorded.get404): Response =>
      new Response(captured.body, {
        status: captured.status,
        headers: { "Content-Type": captured.content_type },
      });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) =>
        reply(init.method === "POST" ? recorded.postStream : recorded.get404),
      ),
    );
    const element = document.createElement(ANSWER_TAG) as AgUiAnswer;
    element.setAttribute("src", "/answers/");
    element.setAttribute("skill", "explain-event");
    element.setAttribute("subject", "42");
    document.body.append(element);
    answerPart(element, "trigger").click();
    await vi.waitFor(() => expect(element.state).toBe("done"));
    // The recorded run wrote no link, so one is placed in the body it drew.
    const link = document.createElement("a");
    link.href = "/orders/42";
    link.textContent = "order 42";
    answerPart(element, "body").append(link);

    click(link, {});

    const frames = recorded.postStream.body.split("\n\n").filter((frame) => frame !== "");
    const messageId = JSON.parse(frames[1]?.slice(5) ?? "{}").messageId;
    expect(element.messageId).toBe(messageId);
    expect(seen.links).toEqual([{ href: EXPECTED_HREF, messageId }]);
  });

  it("fires nothing on a click with ctrlKey held", async () => {
    listen(true);
    const element = await mountAnswer();

    click(answerLink(element), { ctrlKey: true });

    expect(seen.links).toEqual([]);
    expect(seen.prevented).toEqual([false]);
  });
});
