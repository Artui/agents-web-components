import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import type { InboxRow } from "../../src/agents/types.js";
import { INBOX_CHANGE_EVENT } from "../../src/constants.js";
import { type AgUiInbox, defineInbox, INBOX_TAG, type InboxProvider } from "../../src/inbox.js";

/**
 * What Approve and Deny answer, in a real engine: the text of every call is whole and on its
 * own lines, and one too long for the row is read to its end by mouse and by keyboard.
 */

const LINES = "Pay these invoices?\n\nNorthwind: 1200\nContoso: 80";
const LONG = Array.from({ length: 40 }, (_, at) => `Line ${at + 1} of the call`).join("\n");

function waiting(threadId: string, messages: readonly string[], runId = `run-${threadId}`) {
  return {
    threadId,
    agentId: "board",
    title: `Thread ${threadId}`,
    updatedAt: 0,
    preview: "",
    status: "waiting",
    ...(runId === "" ? {} : { runId }),
    interrupts: messages.map((message, at) => ({
      id: `int-${threadId}-${at}`,
      reason: "tool_call",
      message,
      toolCallId: `${threadId}-${at}`,
      metadata: { destructive: false, kind: "approval" },
    })),
  } as InboxRow;
}

async function frame(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
}

type Provider = InboxProvider & { inbox: readonly InboxRow[] };

async function mount(
  rows: readonly InboxRow[],
  variant: "badge" | "list" = "list",
  width = "340px",
): Promise<{ inbox: AgUiInbox; provider: Provider; box: HTMLElement }> {
  const provider = document.createElement("div") as unknown as Provider;
  Object.assign(provider, {
    inbox: rows,
    agents: [{ id: "board", name: "Board", endpoint: "/board/" }],
    openThread: () => Promise.resolve(),
  });
  const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
  inbox.setAttribute("variant", variant);
  const box = document.createElement("div");
  box.style.width = width;
  box.append(inbox);
  document.body.append(provider, box);
  inbox.provider = provider;
  inbox.open = variant === "badge";
  await frame();
  return { inbox, provider, box };
}

function row(inbox: AgUiInbox, threadId: string): HTMLElement {
  return inbox.shadowRoot?.querySelector(`.row[data-thread-id="${threadId}"]`) as HTMLElement;
}

/** The element that directly holds `text`, and the top of each line box the text is drawn on. */
function drawn(root: HTMLElement, text: string): { holder: HTMLElement; tops: number[] } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.includes(text)) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const tops = [...range.getClientRects()].map((rect) => Math.round(rect.top));
      return { holder: node.parentElement as HTMLElement, tops: [...new Set(tops)] };
    }
  }
  throw new Error(`"${text}" is not drawn`);
}

function wording(inbox: AgUiInbox, threadId: string): HTMLElement {
  return row(inbox, threadId).querySelector(".wording") as HTMLElement;
}

function atEnd(element: HTMLElement): boolean {
  return element.scrollHeight - element.clientHeight - element.scrollTop <= 1;
}

beforeAll(() => {
  defineInbox();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("an inbox row with Approve and Deny", () => {
  it("shows the whole of its text, on the lines it was written on", async () => {
    const { inbox } = await mount([waiting("a", [LINES])]);
    const { holder, tops } = drawn(row(inbox, "a"), "Pay these invoices?");
    expect(holder.scrollWidth).toBeLessThanOrEqual(holder.clientWidth);
    expect(holder.scrollHeight).toBeLessThanOrEqual(holder.clientHeight);
    expect(tops.length).toBeGreaterThanOrEqual(3);
    expect(holder.hasAttribute("tabindex")).toBe(false);
  });

  it("breaks a word wider than the row instead of cutting it", async () => {
    const { inbox } = await mount([waiting("a", ["x".repeat(200)])]);
    const { holder, tops } = drawn(row(inbox, "a"), "xxx");
    expect(holder.scrollWidth).toBeLessThanOrEqual(holder.clientWidth);
    expect(tops.length).toBeGreaterThan(1);
  });

  it("shows the text of each call one press answers", async () => {
    const { inbox } = await mount([waiting("a", ["Send the reminder?", "Add the note?"])]);
    const text = row(inbox, "a").textContent;
    expect(text).toContain("Send the reminder?");
    expect(text).toContain("Add the note?");
    expect(text).not.toContain("more");
  });

  it("has its buttons say, to a screen reader, the text they answer", async () => {
    const { inbox } = await mount([
      waiting("a", ["Pay Northwind 1200?"]),
      waiting("b", ["Send the reminder?", "Add the note?"]),
      waiting("c", [LONG]),
    ]);
    const said = {
      a: /^Pay Northwind 1200\?$/,
      b: /Send the reminder\?.*Add the note\?/,
      c: /40 of the/,
    };
    for (const [thread, text] of Object.entries(said)) {
      for (const name of [".approve", ".deny"]) {
        const button = row(inbox, thread).querySelector(name) as HTMLElement;
        await expect.element(button).toHaveAccessibleDescription(text);
      }
    }
    await expect.element(wording(inbox, "c")).toHaveAccessibleName("Approval");
    expect(wording(inbox, "a").hasAttribute("aria-label")).toBe(false);
  });

  it("holds nothing that takes focus inside its button", async () => {
    const { inbox } = await mount([waiting("a", [LONG])]);
    expect(row(inbox, "a").querySelectorAll("button [tabindex]")).toHaveLength(0);
    expect(wording(inbox, "a").closest("button")).toBeNull();
  });

  it("bounds a very long text, says that it goes on, and leaves the next row in reach", async () => {
    const { inbox } = await mount([waiting("a", [LONG]), waiting("b", ["Archive it?"])]);
    const long = wording(inbox, "a");
    expect(long.scrollHeight).toBeGreaterThan(long.clientHeight);
    expect(long.getBoundingClientRect().height).toBeLessThan(200);
    expect(getComputedStyle(long).borderTopWidth).toBe("1px");
    expect(getComputedStyle(long).backgroundImage).toContain("gradient");
    expect(getComputedStyle(wording(inbox, "b")).borderTopWidth).toBe("0px");
    expect(row(inbox, "b").getBoundingClientRect().top).toBeLessThan(300);
  });

  it("is read to its end by keyboard, with the arrows left to it, in the popover", async () => {
    const { inbox } = await mount([waiting("a", [LONG]), waiting("b", ["Archive it?"])], "badge");
    const long = wording(inbox, "a");
    await userEvent.keyboard("{Tab}");
    expect(inbox.shadowRoot?.activeElement).toBe(long);
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(() => long.scrollTop).toBeGreaterThan(0);
    expect(inbox.shadowRoot?.activeElement).toBe(long);
    await userEvent.keyboard("{End}");
    await expect.poll(() => atEnd(long)).toBe(true);
    await userEvent.keyboard("{Tab}");
    expect(inbox.shadowRoot?.activeElement?.classList.contains("approve")).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(inbox.open).toBe(false);
  });

  it("keeps the reader's place and focus when another row comes", async () => {
    const first = waiting("a", [LONG]);
    const { inbox, provider } = await mount([first]);
    wording(inbox, "a").focus();
    wording(inbox, "a").scrollTop = 90;
    provider.inbox = [waiting("b", ["Archive it?"]), first];
    provider.dispatchEvent(new CustomEvent(INBOX_CHANGE_EVENT));
    expect(wording(inbox, "a").scrollTop).toBe(90);
    expect(inbox.shadowRoot?.activeElement).toBe(wording(inbox, "a"));
  });

  it("keeps the places of two rows with the same text apart", async () => {
    const rows = [waiting("a", [LONG]), waiting("b", [LONG])];
    const { inbox, provider } = await mount(rows);
    wording(inbox, "a").scrollTop = 90;
    wording(inbox, "b").scrollTop = 30;
    provider.dispatchEvent(new CustomEvent(INBOX_CHANGE_EVENT));
    expect([wording(inbox, "a").scrollTop, wording(inbox, "b").scrollTop]).toEqual([90, 30]);
  });

  it("starts a changed text at its top, and hands focus to the row when it no longer scrolls", async () => {
    const { inbox, provider } = await mount([waiting("a", [LONG])]);
    wording(inbox, "a").focus();
    wording(inbox, "a").scrollTop = 90;
    provider.inbox = [waiting("a", [`${LONG}\nand one more`])];
    provider.dispatchEvent(new CustomEvent(INBOX_CHANGE_EVENT));
    expect(wording(inbox, "a").scrollTop).toBe(0);
    provider.inbox = [waiting("a", ["Short now?"])];
    provider.dispatchEvent(new CustomEvent(INBOX_CHANGE_EVENT));
    expect(inbox.shadowRoot?.activeElement?.className).toBe("row-main");
  });

  it("fits again when the page gives it another width", async () => {
    const { inbox, box } = await mount([waiting("a", ["word ".repeat(70)])], "list", "900px");
    expect(wording(inbox, "a").hasAttribute("tabindex")).toBe(false);
    box.style.width = "220px";
    await expect.poll(() => wording(inbox, "a").tabIndex).toBe(0);
    expect(wording(inbox, "a").getAttribute("role")).toBe("group");
    box.style.width = "900px";
    await expect.poll(() => wording(inbox, "a").hasAttribute("tabindex")).toBe(false);
    expect(wording(inbox, "a").hasAttribute("role")).toBe(false);
  });
});

describe("an inbox row without Approve and Deny", () => {
  it("keeps its summary on one line, cut where the row ends", async () => {
    const { inbox } = await mount([waiting("a", [LONG, "Archive it?"], "")]);
    const summary = row(inbox, "a").querySelector(".summary") as HTMLElement;
    expect(wording(inbox, "a")).toBeNull();
    expect(summary.textContent).toContain("+1 more");
    expect(summary.getBoundingClientRect().height).toBeLessThan(24);
    expect(summary.scrollWidth).toBeGreaterThan(summary.clientWidth);
    expect(getComputedStyle(summary).textOverflow).toBe("ellipsis");
  });
});
