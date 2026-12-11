import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { InboxRow } from "../../src/agents/types.js";
import { type AgUiInbox, defineInbox, INBOX_TAG, type InboxProvider } from "../../src/inbox.js";

/**
 * The badge's popover is right-anchored to the badge and 22rem wide at most, so a
 * badge a few pixels from a narrow viewport's edge would draw it past that edge;
 * it is measured on open and shifted back, and left where it is when it fits.
 */

function waiting(threadId: string): InboxRow {
  return {
    threadId,
    agentId: "board",
    title: `Thread ${threadId}`,
    updatedAt: 0,
    preview: "",
    status: "waiting",
    interrupts: [
      {
        id: `int-${threadId}`,
        reason: "tool_call",
        message: "Archive the board?",
        toolCallId: threadId,
        metadata: { destructive: false, kind: "approval" },
      },
    ],
  } as InboxRow;
}

async function mount(barStyle: string, dir = "ltr"): Promise<AgUiInbox> {
  const bar = document.createElement("nav");
  bar.dir = dir;
  bar.style.cssText = `display:flex;box-sizing:border-box;width:100%;${barStyle}`;
  const provider = document.createElement("div");
  Object.assign(provider, {
    inbox: [waiting("a"), waiting("b")],
    agents: [],
    openThread: () => Promise.resolve(),
  });
  const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
  bar.append(inbox);
  document.body.append(provider, bar);
  inbox.provider = provider as unknown as InboxProvider;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return inbox;
}

function parts(inbox: AgUiInbox): { badge: HTMLElement; panel: HTMLElement } {
  const root = inbox.shadowRoot as ShadowRoot;
  return {
    badge: root.querySelector(".badge") as HTMLElement,
    panel: root.querySelector(".panel") as HTMLElement,
  };
}

beforeAll(() => {
  defineInbox();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("<ag-ui-inbox> popover against the viewport's edges", () => {
  it("slides back inside a 360px viewport from a badge short of the right edge", async () => {
    await page.viewport(360, 640);
    const inbox = await mount("justify-content:flex-end;padding-right:24px;");
    const { badge, panel } = parts(inbox);
    await userEvent.click(badge);
    const box = panel.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
    expect(box.left).toBeLessThan(1);
  });

  it("slides back from the right edge for a badge at the far end of a right-to-left bar", async () => {
    await page.viewport(360, 640);
    const inbox = await mount("justify-content:flex-start;padding-left:24px;", "rtl");
    const { badge, panel } = parts(inbox);
    await userEvent.click(badge);
    const box = panel.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
  });

  it("follows a resize while open, and settles back where it fits", async () => {
    await page.viewport(1280, 640);
    const inbox = await mount("justify-content:flex-end;padding-right:24px;");
    const { badge, panel } = parts(inbox);
    await userEvent.click(badge);
    expect(panel.getBoundingClientRect().right).toBeCloseTo(badge.getBoundingClientRect().right, 0);
    await page.viewport(360, 640);
    await expect.poll(() => panel.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
    expect(panel.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await page.viewport(1280, 640);
    await expect
      .poll(() => panel.getBoundingClientRect().right)
      .toBeCloseTo(badge.getBoundingClientRect().right, 0);
  });

  it("stays right-aligned to the badge, unshifted, when it fits", async () => {
    await page.viewport(1280, 640);
    const inbox = await mount("justify-content:flex-end;padding-right:24px;");
    const { badge, panel } = parts(inbox);
    await userEvent.click(badge);
    expect(panel.getBoundingClientRect().right).toBeCloseTo(badge.getBoundingClientRect().right, 0);
    expect(getComputedStyle(panel).transform).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  });
});
