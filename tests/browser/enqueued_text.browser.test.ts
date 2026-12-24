/**
 * The text of another agent's answer, inside the messages a run took in while it worked.
 *
 * In a browser because the text is a model's: under happy-dom DOMPurify removes
 * nothing. The bytes are a real django-ag-ui server's, both what it streamed and
 * the thread it gave back. A server before 0.120.0 stored a delivery as separate
 * messages, so a thread of that age is recorded apart.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG, LINK_EVENT, PYDANTIC_AI_ACTIVITY_TYPE } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { LinkDetail } from "../../src/core/events/link_detail.js";
import fixture from "../fixtures/enqueued_text.json";
import split from "../fixtures/enqueued_text_split.json";
import { ENDPOINT, payloadOf, replay, shadow } from "../helpers/recorded_wire.js";

interface Recorded {
  readonly sse: string;
  readonly stored: readonly unknown[];
}

interface Entry {
  readonly role: string;
  readonly content?: unknown;
}

type Setup = (el: AgUiChat) => void;

const nothing: Setup = () => {};

const framesIn = (run: Recorded): string[] =>
  run.sse.split(/(?<=\n\n)/).filter((frame) => frame !== "");

/** The delivery `run` streamed. */
function deliveryOf(run: Recorded): { messageId: string; content: { messages: Entry[] } } {
  const found = framesIn(run)
    .map(payloadOf)
    .find((event) => event["activityType"] === PYDANTIC_AI_ACTIVITY_TYPE.ENQUEUED_MESSAGES);
  return found as unknown as ReturnType<typeof deliveryOf>;
}

/** The text the other agent's model wrote, as the delivery carries it. */
const writtenIn = (run: Recorded): string =>
  deliveryOf(run).content.messages.find((entry) => entry.role === "assistant")?.content as string;

function store(messages: readonly unknown[]): ClientConversationStore {
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () =>
      Promise.resolve(messages.length === 0 ? null : (messages as readonly Message[])),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

async function mount(messages: readonly unknown[], setup: Setup): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", ENDPOINT);
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.style.setProperty("--ag-ui-width", "420px");
  el.conversationStore = store(messages);
  setup(el);
  document.body.append(el);
  await settle();
  return el;
}

/** A chat that has just run `run`. */
async function live(run: Recorded, setup = nothing): Promise<AgUiChat> {
  const el = await mount([], setup);
  await replay(el, framesIn(run));
  await settle();
  return el;
}

/** A chat put back from the thread the server stored for `run`. */
function reloaded(run: Recorded, setup = nothing): Promise<AgUiChat> {
  return mount(run.stored, setup);
}

const WAYS: readonly [string, typeof live][] = [
  ["live", live],
  ["after a reload", reloaded],
];

const TEXT = ".enqueued-messages .message--assistant";

function all(el: AgUiChat, selector: string): HTMLElement[] {
  return [...shadow(el).querySelectorAll<HTMLElement>(selector)];
}

function one(el: AgUiChat, selector: string): HTMLElement {
  const found = all(el, selector);
  expect(found, selector).toHaveLength(1);
  return found[0] as HTMLElement;
}

const texts = (el: AgUiChat, selector: string): (string | undefined)[] =>
  all(el, selector).map((node) => node.textContent?.trim());

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  delete (window as { pwned?: string }).pwned;
});

describe("a model's text in the messages a run took in", () => {
  it.each(WAYS)("is drawn in its place among them, %s", async (_, open) => {
    const el = await open(fixture.mixed);

    expect(
      all(el, ".enqueued-messages > *").map((node) => node.classList.item(1) ?? node.className),
    ).toEqual([
      "child-report",
      "message--assistant",
      "model-file",
      "message--user",
      "enqueued-messages-note",
    ]);
    expect(texts(el, `${TEXT} strong`)).toEqual(["Orders are up 4%"]);
    expect(texts(el, `${TEXT} li`)).toEqual(["North: 12", "South: 9"]);
    expect(texts(el, ".enqueued-messages .child-report-body")).toEqual(["all done"]);
    expect(texts(el, ".enqueued-messages .model-file-name")).toEqual(["image.png"]);
    expect(texts(el, ".enqueued-messages .message--user")).toEqual(["Use that in the summary"]);
    expect(texts(el, ".enqueued-messages-note")).toEqual(["Added during the run"]);
  });

  it.each(["mixed", "hostile", "exchange"] as const)(
    "is drawn from the stored thread as it was live: %s",
    async (name) => {
      const order = (el: AgUiChat): (string | null)[] =>
        all(el, ".answer > *").map((node) => node.classList.item(0));
      const before = await live(fixture[name]);
      const drawn = one(before, ".enqueued-messages").outerHTML;
      const placed = order(before);
      before.remove();

      const el = await reloaded(fixture[name]);

      expect(one(el, ".enqueued-messages").outerHTML).toBe(drawn);
      expect(order(el)).toEqual(placed);
      expect(all(el, ".enqueued-messages .message-actions")).toEqual([]);
    },
  );

  it.each(WAYS)("leaves a tool call and its result out, %s", async (_, open) => {
    const el = await open(fixture.exchange);

    expect(texts(el, TEXT)).toEqual(["Let me count.", "There are 21 orders."]);
    expect(texts(el, ".enqueued-messages")[0]).not.toContain("21 rows");
    expect(all(el, ".enqueued-messages .tool-call")).toEqual([]);
  });

  it.each(WAYS)("is sanitised, with no image by default, %s", async (_, open) => {
    const el = await open(fixture.hostile);
    await settle();

    const text = one(el, TEXT);
    expect(text.querySelector("b")?.textContent).toBe("bold");
    expect(
      text.querySelector("script, iframe, img, [onerror], [href], [class], [data-status]"),
    ).toBeNull();
    expect((window as { pwned?: string }).pwned).toBeUndefined();
  });

  it.each(WAYS)("shows its images where the host allows them, %s", async (_, open) => {
    const el = await open(fixture.hostile, (chat) => {
      chat.allowImages = true;
    });
    await settle();

    const text = one(el, TEXT);
    expect([...text.querySelectorAll("img")].map((image) => image.alt)).toEqual(["raw", "drawn"]);
    expect(text.querySelector("script, iframe, [onerror], [href], [class]")).toBeNull();
    expect((window as { pwned?: string }).pwned).toBeUndefined();
  });

  it.each([false, true])("has the markup an answer has, images allowed: %s", async (allowed) => {
    for (const run of [fixture.mixed, fixture.hostile]) {
      const el = await live(run, (chat) => {
        chat.allowImages = allowed;
      });

      const answer = el.appendMessage("assistant", writtenIn(run));

      expect(one(el, TEXT).innerHTML).toBe(answer.innerHTML);
      el.remove();
    }
  });

  it.each(WAYS)("draws the same when the server names the model, %s", async (_, open) => {
    const plain = one(await open(fixture.mixed), ".enqueued-messages").outerHTML;
    const { content } = deliveryOf(fixture.mixed);
    const source = { kind: "web", url: "https://example.com/orders", title: "Orders" };
    const metadata = {
      model_id: "function:helper",
      citations: [{ sources: [source], anchor: null }],
    };
    const named = {
      messages: content.messages.map((entry) =>
        entry.role === "assistant" ? { ...entry, metadata } : entry,
      ),
    };
    const sse = fixture.mixed.sse.replace(JSON.stringify(content), () => JSON.stringify(named));
    expect(sse).toContain("function:helper");
    document.body.replaceChildren();

    const el = await open({ ...fixture.mixed, sse });

    expect(one(el, ".enqueued-messages").outerHTML).toBe(plain);
    expect(texts(el, `${TEXT} strong`)).toEqual(["Orders are up 4%"]);
  });
});

describe("beside the run's own answer, a model's text in a delivery", () => {
  it.each(["", "classic", "code", "quiet", "soft", "ledger"])(
    "looks as the answer does, in theme '%s'",
    async (theme) => {
      const el = await live(fixture.mixed, (chat) => {
        chat.setAttribute("theme", theme);
      });
      const answer = el.appendMessage("assistant", writtenIn(fixture.mixed));

      const looks = (bubble: HTMLElement): string[] =>
        ["", "a", "pre", "code"].flatMap((selector) => {
          const node = selector === "" ? bubble : (bubble.querySelector(selector) as HTMLElement);
          const style = getComputedStyle(node);
          return [style.color, style.backgroundColor, style.font, style.padding, style.whiteSpace];
        });
      expect(looks(one(el, TEXT))).toEqual(looks(answer));
    },
  );

  it.each(WAYS)("is not a second answer, %s", async (_, open) => {
    const footers: string[] = [];
    const el = await open(fixture.mixed, (chat) => {
      chat.renderMessageFooter = ({ content }) => {
        footers.push(content);
        return null;
      };
    });

    expect(footers).toEqual(["Done."]);
    expect(all(el, ".message-actions")).toHaveLength(1);
    expect(all(el, ".enqueued-messages .message-actions")).toEqual([]);
    expect(texts(el, "[aria-live='polite']").join(" ")).not.toContain("Orders are up");
  });

  it("offers its links to the host, as an answer's, with no message id", async () => {
    const el = await live(fixture.mixed);
    const heard: LinkDetail[] = [];
    el.addEventListener(LINK_EVENT, (event) => {
      heard.push((event as CustomEvent<LinkDetail>).detail);
      event.preventDefault();
    });

    one(el, `${TEXT} a`).click();

    expect(heard).toEqual([{ href: "https://example.com/orders", messageId: null }]);
  });

  it.each(WAYS)("does not fade in, as the user's lines do not, %s", async (_, open) => {
    const el = await open(fixture.mixed, (chat) => {
      chat.setAttribute("data-text-animation", "fade");
    });

    expect(getComputedStyle(one(el, TEXT)).animationName).toBe("none");
  });

  it.each(["260px", "375px"])("starts at its edge and fits a panel %s wide", async (width) => {
    const el = await live(fixture.mixed, (chat) => {
      chat.style.setProperty("--ag-ui-width", width);
    });

    const column = one(el, ".enqueued-messages").getBoundingClientRect();
    const text = one(el, TEXT).getBoundingClientRect();
    const answer = all(el, ".answer > .message--assistant").at(-1) as HTMLElement;
    expect(text.left).toBeCloseTo(answer.getBoundingClientRect().left, 0);
    expect(text.right).toBeLessThanOrEqual(column.right + 0.5);
  });
});

describe("a thread stored before django-ag-ui 0.120.0, with a delivery as separate messages", () => {
  it("draws the model's text once, as an ordinary answer with its action row", async () => {
    const footers: string[] = [];
    const el = await mount(split.mixed.stored, (chat) => {
      chat.renderMessageFooter = ({ content }) => {
        footers.push(content);
        return null;
      };
    });

    expect(all(el, ".enqueued-messages")).toEqual([]);
    expect(texts(el, ".messages .message--assistant strong")).toEqual(["Orders are up 4%"]);
    const answer = all(el, ".answer > .message--assistant")[0] as HTMLElement;
    expect(answer.nextElementSibling?.className).toBe("message-actions");
    expect(footers).toEqual([expect.stringContaining("Orders are up 4%"), "Done."]);
    expect(texts(el, ".child-report-body")).toEqual(["all done"]);
    expect(texts(el, ".model-file-name")).toEqual(["image.png"]);
    expect(texts(el, ".message--user")).toEqual(["hi", "Use that in the summary"]);
  });

  it("draws the tool call a delivery held, and its prompt as a user's line", async () => {
    const el = await mount(split.exchange.stored, nothing);

    expect(texts(el, ".message--user")).toEqual(["hi", "Count the orders", "Use that count"]);
    expect(all(el, ".tool-call")).toHaveLength(2);
    expect(texts(el, ".tool-call")[1]).toContain("21 rows");
  });
});
