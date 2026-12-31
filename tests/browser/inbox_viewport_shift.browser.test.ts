import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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

async function mount(
  barStyle: string,
  dir = "ltr",
  beforeAttach: (inbox: AgUiInbox) => void = () => {},
): Promise<AgUiInbox> {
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
  inbox.provider = provider as unknown as InboxProvider;
  beforeAttach(inbox);
  bar.append(inbox);
  document.body.append(provider, bar);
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
  vi.restoreAllMocks();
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

  it("measures the panel unshifted again on each resize, not from the last shift", async () => {
    await page.viewport(360, 640);
    const inbox = await mount("justify-content:flex-end;padding-right:24px;");
    const { badge, panel } = parts(inbox);
    await userEvent.click(badge);
    await page.viewport(350, 640);
    await expect.poll(() => panel.getBoundingClientRect().right).toBeLessThanOrEqual(350);
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(panel.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
  });

  it.each([
    ["right", "justify-content:flex-end;padding-right:24px;"],
    ["left", "justify-content:flex-start;padding-left:24px;"],
  ])(
    "places a list opened off the page as one opened on it, the badge at the %s edge",
    async (_edge, barStyle) => {
      await page.viewport(360, 640);
      const onPage = await mount(barStyle);
      onPage.open = true;
      const expected = parts(onPage).panel.getBoundingClientRect().toJSON();
      document.body.replaceChildren();

      // No frame is awaited between the attaching and the measure: a late resize would place it.
      let measured: unknown;
      await mount(barStyle, "ltr", (inbox) => {
        inbox.open = true;
        queueMicrotask(() => {
          measured = parts(inbox).panel.getBoundingClientRect().toJSON();
        });
      });

      expect(measured).toEqual(expected);
    },
  );

  it("stops listening for resizes when the inbox leaves the page while open", async () => {
    await page.viewport(360, 640);
    const inbox = await mount("justify-content:flex-end;padding-right:24px;");
    const added: unknown[] = [];
    const removed: unknown[] = [];
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => {
      if (type === "resize") {
        added.push(listener);
      }
      add(type, listener, options);
    });
    vi.spyOn(window, "removeEventListener").mockImplementation((type, listener, options) => {
      if (type === "resize") {
        removed.push(listener);
      }
      remove(type, listener, options);
    });
    await userEvent.click(parts(inbox).badge);
    inbox.remove();

    expect(added.length).toBeGreaterThan(0);
    expect(removed).toEqual(added);
  });

  it("draws the list variant in flow, however far the badge's panel was shifted", async () => {
    await page.viewport(360, 640);
    const inbox = await mount("justify-content:flex-end;padding-right:24px;");
    await userEvent.click(parts(inbox).badge);
    expect(getComputedStyle(parts(inbox).panel).transform).not.toBe("none");
    inbox.variant = "list";
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(getComputedStyle(parts(inbox).panel).transform).toBe("none");
  });
});
