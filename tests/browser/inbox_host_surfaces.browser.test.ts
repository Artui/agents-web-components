import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { InboxRow } from "../../src/agents/types.js";
import { type AgUiInbox, defineInbox, INBOX_TAG, type InboxProvider } from "../../src/inbox.js";

/**
 * What a host puts in the inbox, laid out by a real engine: its icon in place
 * of the tray, its empty prompt in place of the text, its footer under the
 * list in the popover and in the list, and its own row content.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

function waiting(threadId: string, title: string): InboxRow {
  return {
    threadId,
    agentId: "board",
    title,
    updatedAt: Date.now() - 3 * 60 * 60 * 1000,
    preview: "",
    status: "waiting",
    runId: `run-${threadId}`,
    interrupts: [
      {
        id: `int-${threadId}`,
        reason: "tool_call",
        message: "Archive the board and every card on it?",
        toolCallId: threadId,
        metadata: { destructive: false, kind: "approval" },
      },
    ],
  } as InboxRow;
}

function fakeProvider(rows: readonly InboxRow[]): InboxProvider {
  const element = document.createElement("div") as unknown as InboxProvider;
  Object.assign(element, {
    inbox: rows,
    agents: [{ id: "board", name: "Board", endpoint: "/board/" }],
    openThread: () => Promise.resolve(),
  });
  return element;
}

async function mount(
  rows: readonly InboxRow[],
  variant: "badge" | "list",
  children: readonly Element[] = [],
  width = "100%",
): Promise<AgUiInbox> {
  const bar = document.createElement("nav");
  bar.style.cssText = `display:flex;justify-content:flex-end;width:${width};`;
  const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
  inbox.setAttribute("variant", variant);
  if (variant === "list") {
    inbox.style.width = "100%";
  }
  inbox.append(...children);
  bar.append(inbox);
  document.body.append(bar);
  inbox.provider = fakeProvider(rows);
  await frame();
  return inbox;
}

function frame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function one(inbox: AgUiInbox, selector: string): HTMLElement {
  const found = (inbox.shadowRoot as ShadowRoot).querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

function inside(child: Element, parent: Element): void {
  const inner = child.getBoundingClientRect();
  const outer = parent.getBoundingClientRect();
  expect(inner.width).toBeGreaterThan(0);
  expect(inner.left).toBeGreaterThanOrEqual(outer.left - 0.5);
  expect(inner.right).toBeLessThanOrEqual(outer.right + 0.5);
  expect(inner.top).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(inner.bottom).toBeLessThanOrEqual(outer.bottom + 0.5);
}

function footerLink(): HTMLAnchorElement {
  const link = document.createElement("a");
  link.slot = "footer";
  link.href = "#all";
  link.textContent = "See all";
  return link;
}

beforeAll(() => {
  defineInbox();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("the icon slot", () => {
  it("draws a host's icon in the badge in place of the tray, at the tray's size", async () => {
    const icon = document.createElementNS(SVG_NS, "svg");
    icon.setAttribute("slot", "icon");
    icon.setAttribute("viewBox", "0 0 10 10");
    const inbox = await mount([waiting("a", "One")], "badge", [icon]);
    const badge = one(inbox, ".badge");
    inside(icon, badge);
    expect(icon.getBoundingClientRect().width).toBe(20);
    expect(icon.getBoundingClientRect().height).toBe(20);
    expect(one(inbox, "svg[part='icon']").getBoundingClientRect().width).toBe(0);
  });

  it("draws the tray when the host slots nothing", async () => {
    const inbox = await mount([], "badge");
    expect(one(inbox, "svg[part='icon']").getBoundingClientRect().width).toBe(20);
  });
});

describe("the empty slot", () => {
  it("draws a host's prompt in place of the empty text", async () => {
    const prompt = document.createElement("p");
    prompt.slot = "empty";
    prompt.textContent = "All caught up.";
    const inbox = await mount([], "list", [prompt]);
    inside(prompt, one(inbox, ".empty"));
    const fallback = document.createRange();
    fallback.selectNodeContents(one(inbox, "slot[name='empty']"));
    expect(fallback.toString()).toBe("Nothing needs you");
    expect(fallback.getClientRects()).toHaveLength(0);
  });
});

describe("the footer slot", () => {
  it("lays out nothing when the host slots nothing", async () => {
    const inbox = await mount([waiting("a", "One")], "list");
    expect(one(inbox, ".footer").getBoundingClientRect().height).toBe(0);
  });

  it("draws the host's link under the list, inside the open popover", async () => {
    const link = footerLink();
    const inbox = await mount([waiting("a", "One"), waiting("b", "Two")], "badge", [link]);
    inbox.open = true;
    await frame();
    inside(link, one(inbox, ".panel"));
    expect(link.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      one(inbox, ".list").getBoundingClientRect().bottom - 0.5,
    );
  });

  it("leaves a link the host hid out of the layout", async () => {
    const link = footerLink();
    link.hidden = true;
    const inbox = await mount([waiting("a", "One")], "list", [link]);
    expect(getComputedStyle(link).display).toBe("none");
    expect(link.getBoundingClientRect().height).toBe(0);
    expect(one(inbox, ".footer").getBoundingClientRect().height).toBe(0);
  });

  it("hides with the closed popover", async () => {
    const link = footerLink();
    await mount([waiting("a", "One")], "badge", [link]);
    expect(link.getBoundingClientRect().height).toBe(0);
  });

  it("draws the host's link under the list in the list variant", async () => {
    const link = footerLink();
    const inbox = await mount([waiting("a", "One")], "list", [link]);
    inside(link, one(inbox, ".panel"));
    expect(link.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      one(inbox, ".list").getBoundingClientRect().bottom - 0.5,
    );
  });

  it("keeps the popover open when Tab reaches the host's link", async () => {
    const link = footerLink();
    const inbox = await mount([waiting("a", "One")], "badge", [link]);
    inbox.open = true;
    await frame();
    expect((inbox.shadowRoot as ShadowRoot).activeElement?.className).toBe("row-main");
    link.focus();
    await frame();
    expect(document.activeElement).toBe(link);
    expect(inbox.open).toBe(true);
    expect(one(inbox, ".panel").getBoundingClientRect().height).toBeGreaterThan(0);
  });
});

describe("row detail and renderRow", () => {
  it("keeps a detail row's time, title and summary inside a narrow list's row, the title cut", async () => {
    const inbox = await mount(
      [waiting("a", "A conversation whose title runs long enough to be cut")],
      "list",
      [],
      "240px",
    );
    inbox.rowDetail = true;
    await frame();
    const row = one(inbox, ".row-main");
    const title = one(inbox, ".title");
    const time = one(inbox, ".time");
    expect(row.getBoundingClientRect().width).toBeLessThanOrEqual(240);
    for (const part of [one(inbox, ".mark"), title, time, one(inbox, ".summary")]) {
      inside(part, row);
    }
    expect(time.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().right - 0.5,
    );
    expect(title.scrollWidth).toBeGreaterThan(title.clientWidth);
    expect(getComputedStyle(title).textOverflow).toBe("ellipsis");
  });

  it("keeps a detail row's time, title and summary inside the popover's row", async () => {
    const inbox = await mount(
      [waiting("a", "A conversation whose title runs long enough to be cut")],
      "badge",
      [],
      "240px",
    );
    inbox.rowDetail = true;
    inbox.open = true;
    await frame();
    const row = one(inbox, ".row-main");
    const time = one(inbox, ".time");
    for (const part of [one(inbox, ".mark"), one(inbox, ".title"), time, one(inbox, ".summary")]) {
      inside(part, row);
    }
    expect(time.textContent).toBe("3h ago");
    expect(time.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      one(inbox, ".title").getBoundingClientRect().right - 0.5,
    );
    expect(one(inbox, ".summary").getBoundingClientRect().top).toBeGreaterThanOrEqual(
      time.getBoundingClientRect().bottom - 0.5,
    );
  });

  it("lays a host's row content across the whole row button", async () => {
    const inbox = await mount([waiting("a", "One")], "list");
    inbox.renderRow = (row) => {
      const node = document.createElement("div");
      node.className = "mine";
      node.textContent = row.title;
      return node;
    };
    await frame();
    const main = one(inbox, ".row-main");
    const mine = one(inbox, ".mine");
    inside(mine, main);
    const style = getComputedStyle(main);
    const padding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
    expect(mine.getBoundingClientRect().width).toBeCloseTo(main.clientWidth - padding, 0);
  });
});
