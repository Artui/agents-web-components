import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { InboxRow } from "../../src/agents/types.js";
import { type AgUiInbox, defineInbox, INBOX_TAG, type InboxProvider } from "../../src/inbox.js";

/**
 * The inbox's loading, failed and answered states in a real engine: what is
 * laid out in each, where focus goes when Try again leaves, and that a decided
 * row still fits a narrow rail.
 */

type State = "loading" | "read" | "failed";

function waiting(threadId: string): InboxRow {
  return {
    threadId,
    agentId: "board",
    title: `Thread ${threadId}`,
    updatedAt: 0,
    preview: "",
    status: "waiting",
    runId: `run-${threadId}`,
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

/** A provider whose state a test sets, and whose refresh ends when the test says. */
class Provider {
  readonly element = document.createElement("div") as unknown as InboxProvider;
  finish: () => void = () => undefined;

  constructor(state: State, rows: readonly InboxRow[]) {
    Object.assign(this.element, {
      agents: [{ id: "board", name: "Board", endpoint: "/nowhere/" }],
      openThread: () => Promise.resolve(),
      refresh: () => new Promise<void>((resolve) => (this.finish = resolve)),
    });
    this.now(state, rows);
  }

  now(state: State, rows: readonly InboxRow[]): void {
    Object.assign(this.element, { inbox: rows, inboxState: state });
    this.element.dispatchEvent(new CustomEvent("ag-ui-inbox-change"));
  }
}

function mount(provider: Provider, variant: "badge" | "list", width = "292px"): AgUiInbox {
  const rail = document.createElement("div");
  rail.style.width = width;
  const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
  inbox.variant = variant;
  rail.append(inbox);
  document.body.append(provider.element, rail);
  inbox.provider = provider.element;
  return inbox;
}

function find<T extends HTMLElement>(inbox: AgUiInbox, selector: string): T {
  return (inbox.shadowRoot as ShadowRoot).querySelector(selector) as T;
}

function focused(inbox: AgUiInbox): string {
  return (inbox.shadowRoot as ShadowRoot).activeElement?.className ?? "none";
}

/** The lines and the button that take up room. */
function laidOut(inbox: AgUiInbox): string[] {
  return ["empty", "loading", "failed", "stale", "retry"].filter(
    (name) => (find(inbox, `.${name}`)?.getBoundingClientRect().height ?? 0) > 0,
  );
}

beforeAll(() => defineInbox());
beforeEach(() => page.viewport(414, 800));
afterEach(() => document.body.replaceChildren());

describe("<ag-ui-inbox> states in Chromium", () => {
  it("lays out only what the state says", () => {
    const provider = new Provider("loading", []);
    const inbox = mount(provider, "list");
    expect(laidOut(inbox)).toEqual(["loading"]);
    provider.now("failed", []);
    expect(laidOut(inbox)).toEqual(["failed", "retry"]);
    provider.now("failed", [waiting("a")]);
    expect(laidOut(inbox)).toEqual(["stale", "retry"]);
    provider.now("read", [waiting("a")]);
    expect(laidOut(inbox)).toEqual([]);
    provider.now("read", []);
    expect(laidOut(inbox)).toEqual(["empty"]);
  });

  it("draws a host's nodes in place of the loading and the failed text", () => {
    const provider = new Provider("loading", []);
    const inbox = mount(provider, "list");
    inbox.innerHTML = '<b slot="loading">Hold on</b><b slot="failed">It broke</b>';
    const heights = (): number[] =>
      [...inbox.children].map((child) => child.getBoundingClientRect().height);
    expect(heights()).toEqual([expect.any(Number), 0]);
    expect(heights()[0]).toBeGreaterThan(0);
    provider.now("failed", []);
    expect(heights()[0]).toBe(0);
    expect(heights()[1]).toBeGreaterThan(0);
  });

  it("keeps focus on Try again while it is out, then hands it to the first row", async () => {
    const provider = new Provider("failed", []);
    const inbox = mount(provider, "list");
    await userEvent.tab();
    expect(focused(inbox)).toBe("action retry");
    await userEvent.keyboard("{Enter}");
    expect(laidOut(inbox)).toEqual(["loading", "retry"]);
    expect(focused(inbox)).toBe("action retry");

    provider.now("read", [waiting("a"), waiting("b")]);
    provider.finish();
    expect(focused(inbox)).toBe("row-main");
    expect(find(inbox, ".row-main:focus").closest<HTMLElement>(".row")?.dataset["threadId"]).toBe(
      "a",
    );
  });

  it("hands focus to the list, or to a popover's badge or row, when a later read brings the inbox", () => {
    const provider = new Provider("failed", []);
    const list = mount(provider, "list");
    find(list, ".retry").focus();
    provider.now("read", []);
    expect(focused(list)).toBe("panel");

    provider.now("failed", []);
    const badge = mount(provider, "badge");
    badge.open = true;
    find(badge, ".retry").focus();
    provider.now("read", []);
    expect(focused(badge)).toBe("badge");

    provider.now("failed", []);
    find(badge, ".retry").focus();
    provider.now("read", [waiting("a")]);
    expect(focused(badge)).toBe("row-main");
  });

  it("takes no focus that was not on Try again", () => {
    const provider = new Provider("failed", []);
    const inbox = mount(provider, "list");
    provider.now("read", [waiting("a")]);
    expect(focused(inbox)).toBe("none");
  });

  it.each(["240px", "292px", "359px"])(
    "keeps a decided row's words inside a %s rail, beside its buttons",
    (width) => {
      const inbox = mount(new Provider("read", [waiting("a")]), "list", width);
      find(inbox, ".approve").click();
      const row = find(inbox, ".row").getBoundingClientRect();
      const decision = find(inbox, ".decision");
      expect(decision.textContent).toBe("Approved");
      for (const part of [decision, find(inbox, ".approve"), find(inbox, ".deny")]) {
        const box = part.getBoundingClientRect();
        expect(box.left).toBeGreaterThanOrEqual(row.left);
        expect(box.right).toBeLessThanOrEqual(row.right);
        expect(box.bottom).toBeLessThanOrEqual(row.bottom);
      }
    },
  );
});
