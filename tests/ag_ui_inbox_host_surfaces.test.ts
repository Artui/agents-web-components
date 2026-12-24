import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InboxRow } from "../src/agents/types.js";
import { type AgUiInbox, defineInbox, INBOX_TAG, type InboxProvider } from "../src/inbox.js";

defineInbox();

const NOW = Date.parse("2026-12-10T12:00:00Z");
const MINUTE = 60 * 1000;

function waiting(threadId: string, updatedAt: number, extra: Partial<InboxRow> = {}): InboxRow {
  return {
    threadId,
    agentId: "board",
    title: `Thread ${threadId}`,
    updatedAt,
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
    ...extra,
  } as InboxRow;
}

function fakeProvider(rows: readonly InboxRow[]): InboxProvider & { opened: string[] } {
  const opened: string[] = [];
  const element = document.createElement("div") as unknown as InboxProvider & {
    opened: string[];
  };
  Object.assign(element, {
    inbox: rows,
    agents: [{ id: "board", name: "Board", endpoint: "/board/" }],
    opened,
    openThread: (agentId: string, threadId: string) => {
      opened.push(`${agentId}/${threadId}`);
      return Promise.resolve();
    },
  });
  return element;
}

function mount(
  rows: readonly InboxRow[],
  attributes: Record<string, string> = {},
  children: readonly Element[] = [],
): AgUiInbox {
  const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
  for (const [name, value] of Object.entries(attributes)) {
    inbox.setAttribute(name, value);
  }
  inbox.append(...children);
  document.body.append(inbox);
  inbox.provider = fakeProvider(rows);
  return inbox;
}

function shadow(inbox: AgUiInbox): ShadowRoot {
  return inbox.shadowRoot as ShadowRoot;
}

function one(inbox: AgUiInbox, selector: string): HTMLElement {
  const found = shadow(inbox).querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

function slotted(name: string, tag = "span"): HTMLElement {
  const node = document.createElement(tag);
  node.slot = name;
  node.textContent = name;
  return node;
}

function times(inbox: AgUiInbox): string[] {
  return [...shadow(inbox).querySelectorAll(".time")].map((time) => time.textContent as string);
}

beforeEach(() => {
  document.body.replaceChildren();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("<ag-ui-inbox> slots", () => {
  it("draws the badge's mark in an icon slot, today's tray as its fallback", () => {
    const inbox = mount([]);
    const slot = one(inbox, ".badge slot[name='icon']") as HTMLSlotElement;
    expect(slot.querySelector("svg")?.getAttribute("part")).toBe("icon");
    const own = slotted("icon", "img");
    inbox.append(own);
    expect(slot.assignedElements()).toEqual([own]);
  });

  it("draws the empty text as an empty slot's fallback, which strings still translate", () => {
    const inbox = mount([], { variant: "list" });
    const slot = one(inbox, ".empty slot[name='empty']") as HTMLSlotElement;
    expect(slot.textContent).toBe("Nothing needs you");
    inbox.strings = { empty: "Alles erledigt" };
    expect(one(inbox, ".empty slot[name='empty']")).toBe(slot);
    expect(slot.textContent).toBe("Alles erledigt");
    const own = slotted("empty");
    inbox.append(own);
    expect(slot.assignedElements()).toEqual([own]);
  });

  it.each(["badge", "list"] as const)(
    "puts a footer slot under the list in the %s's panel",
    (variant) => {
      const own = slotted("footer", "a");
      const inbox = mount([waiting("a", NOW)], { variant }, [own]);
      const footer = one(inbox, ".panel > .footer");
      expect(footer.getAttribute("part")).toBe("footer");
      expect(footer.previousElementSibling?.className).toBe("empty");
      expect(
        (footer.querySelector("slot[name='footer']") as HTMLSlotElement).assignedElements(),
      ).toEqual([own]);
    },
  );

  it("keeps the popover open while focus moves to a link the host slotted into it", () => {
    const own = slotted("footer", "a");
    own.setAttribute("href", "#all");
    const inbox = mount([waiting("a", NOW)], {}, [own]);
    inbox.open = true;
    const row = one(inbox, ".row-main");
    row.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true, relatedTarget: own }),
    );
    expect(inbox.open).toBe(true);
    row.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true, relatedTarget: document.body }),
    );
    expect(inbox.open).toBe(false);
  });
});

describe("<ag-ui-inbox> row detail", () => {
  it("draws no time without data-row-detail", () => {
    const inbox = mount([waiting("a", NOW - 5 * MINUTE)]);
    expect(inbox.rowDetail).toBe(false);
    expect(times(inbox)).toEqual([]);
  });

  it.each(["badge", "list"] as const)(
    "draws each row's time under data-row-detail in the %s",
    (variant) => {
      const inbox = mount(
        [
          waiting("a", NOW - 10 * 1000),
          waiting("b", Number.NaN),
          waiting("c", NOW - 5 * MINUTE),
          waiting("d", NOW - 3 * 60 * MINUTE),
          waiting("e", NOW - 2 * 24 * 60 * MINUTE),
          waiting("f", NOW - 15 * 24 * 60 * MINUTE),
        ],
        { variant, "data-row-detail": "" },
      );
      expect(inbox.rowDetail).toBe(true);
      expect(times(inbox)).toEqual([
        "just now",
        "just now",
        "5m ago",
        "3h ago",
        "2d ago",
        "2w ago",
      ]);
      expect(one(inbox, ".time").getAttribute("part")).toBe("row-time");
      expect(one(inbox, ".row-main").hasAttribute("data-detail")).toBe(true);
    },
  );

  it("translates the time by strings", () => {
    const inbox = mount([waiting("a", NOW - 5 * MINUTE)], { "data-row-detail": "" });
    inbox.strings = { minutesAgo: "vor {n} Min." };
    expect(times(inbox)).toEqual(["vor 5 Min."]);
  });

  it("toggles by the rowDetail property without closing an open popover", () => {
    const inbox = mount([waiting("a", NOW - 5 * MINUTE)]);
    inbox.open = true;
    inbox.rowDetail = true;
    expect(inbox.hasAttribute("data-row-detail")).toBe(true);
    expect(times(inbox)).toEqual(["5m ago"]);
    expect(inbox.open).toBe(true);
    inbox.rowDetail = false;
    expect(times(inbox)).toEqual([]);
    expect(inbox.open).toBe(true);
  });
});

describe("<ag-ui-inbox> renderRow", () => {
  it("draws a host's node inside the row's button, keeping its select and its answers", () => {
    const inbox = mount([waiting("a", NOW), waiting("b", NOW)], { "data-row-detail": "" });
    const seen: string[] = [];
    inbox.renderRow = (row) => {
      seen.push(row.threadId);
      if (row.threadId === "b") {
        return null;
      }
      const node = document.createElement("strong");
      node.className = "mine";
      node.textContent = `${row.title} (${row.interrupts.length})`;
      return node;
    };
    expect(seen).toEqual(["a", "b"]);
    const [custom, builtIn] = [...shadow(inbox).querySelectorAll<HTMLElement>(".row")];
    const main = custom?.querySelector(".row-main") as HTMLButtonElement;
    expect([...main.children].map((child) => child.className)).toEqual(["mine"]);
    expect(main.textContent).toBe("Thread a (1)");
    expect(main.hasAttribute("data-custom")).toBe(true);
    expect(custom?.querySelector(".approve")).not.toBeNull();
    expect(builtIn?.querySelector(".row-main .title")?.textContent).toContain("Thread b");
    expect(builtIn?.querySelector(".row-main")?.hasAttribute("data-custom")).toBe(false);
    main.click();
    expect((inbox.provider as InboxProvider & { opened: string[] }).opened).toEqual(["board/a"]);
  });

  it("draws the built-in rows again once set back to null", () => {
    const inbox = mount([waiting("a", NOW)]);
    expect(inbox.renderRow).toBeNull();
    const render = (): Node => document.createTextNode("mine");
    inbox.renderRow = render;
    expect(inbox.renderRow).toBe(render);
    expect(one(inbox, ".row-main").textContent).toBe("mine");
    inbox.renderRow = null;
    expect(one(inbox, ".row-main .title").textContent).toContain("Thread a");
  });
});

describe("<ag-ui-inbox> row time tick", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date", "setInterval", "clearInterval"] });
  });

  const rows = (): readonly InboxRow[] => [waiting("a", NOW - 4 * MINUTE)];
  const detail = { variant: "list", "data-row-detail": "" };

  it("moves a row's time on with the clock, keeping the row and its focus", () => {
    const inbox = mount(rows(), detail);
    const request = vi.spyOn(globalThis, "fetch");
    const approve = one(inbox, ".approve");
    approve.focus();
    expect(times(inbox)).toEqual(["4m ago"]);
    vi.advanceTimersByTime(MINUTE);
    expect(times(inbox)).toEqual(["5m ago"]);
    expect(one(inbox, ".approve")).toBe(approve);
    expect(shadow(inbox).activeElement).toBe(approve);
    expect(request).not.toHaveBeenCalled();
    inbox.strings = { minutesAgo: "vor {n} Min." };
    vi.advanceTimersByTime(MINUTE);
    expect(times(inbox)).toEqual(["vor 6 Min."]);
    request.mockRestore();
  });

  it("leaves no timer behind once off the page, and none for rows without a time", () => {
    const inbox = mount(rows(), detail);
    expect(vi.getTimerCount()).toBe(1);
    inbox.rowDetail = false;
    expect(vi.getTimerCount()).toBe(0);
    inbox.rowDetail = true;
    inbox.remove();
    expect(vi.getTimerCount()).toBe(0);
    inbox.provider = fakeProvider(rows());
    expect(vi.getTimerCount()).toBe(0);
    document.body.append(inbox);
    expect(vi.getTimerCount()).toBe(1);
    inbox.provider = fakeProvider([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("<ag-ui-inbox> formatRelativeTime", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date", "setInterval", "clearInterval"] });
  });

  const rows = (): readonly InboxRow[] => [waiting("a", NOW - 4 * MINUTE)];
  const detail = { variant: "list", "data-row-detail": "" };
  const inGerman = (timestamp: number): string =>
    `vor ${(Date.now() - timestamp) / MINUTE} Minuten`;

  it("has none by default", () => {
    expect(mount(rows(), detail).formatRelativeTime).toBeNull();
  });

  it("words the built-in rows' times by the host's formatter", () => {
    const inbox = mount([], detail);
    inbox.formatRelativeTime = inGerman;
    inbox.provider = fakeProvider(rows());
    expect(times(inbox)).toEqual(["vor 4 Minuten"]);
  });

  it("applies one set or cleared on drawn rows at the next minute's update", () => {
    const inbox = mount(rows(), detail);
    inbox.formatRelativeTime = inGerman;
    vi.advanceTimersByTime(MINUTE);
    expect(times(inbox)).toEqual(["vor 5 Minuten"]);
    inbox.formatRelativeTime = null;
    vi.advanceTimersByTime(MINUTE);
    expect(times(inbox)).toEqual(["6m ago"]);
  });

  /** An inbox that has its formatter before it draws a row. */
  function formatted(format: unknown, listed: readonly InboxRow[]): AgUiInbox {
    const inbox = mount([], detail);
    inbox.formatRelativeTime = format as AgUiInbox["formatRelativeTime"];
    inbox.provider = fakeProvider(listed);
    return inbox;
  }

  const two = (): readonly InboxRow[] => [waiting("a", NOW - 4 * MINUTE), waiting("b", Number.NaN)];

  it("keeps every row, in its own words where the formatter throws", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const format = vi.fn((ts: number) =>
      new Intl.DateTimeFormat("en-US", { timeZone: "UTC" }).format(ts),
    );
    const inbox = formatted(format, two());
    expect(times(inbox)).toEqual(["12/10/2026", "just now"]);
    expect(format).toHaveBeenCalledWith(Number.NaN);
    vi.advanceTimersByTime(MINUTE);
    expect(times(inbox)).toEqual(["12/10/2026", "just now"]);
    expect(warn.mock.calls).toEqual([
      [
        "ag-ui-inbox: formatRelativeTime failed, so the inbox's own words say the time",
        expect.any(RangeError),
      ],
    ]);
    warn.mockRestore();
  });

  it("falls back at a minute's update too, warning once for each formatter set", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let broken = false;
    const failing = (): string => {
      if (broken) {
        throw new Error("no locale");
      }
      return "then";
    };
    const inbox = formatted(failing, two());
    expect(times(inbox)).toEqual(["then", "then"]);
    broken = true;
    vi.advanceTimersByTime(MINUTE);
    expect(times(inbox)).toEqual(["5m ago", "just now"]);
    vi.advanceTimersByTime(MINUTE);
    expect(warn).toHaveBeenCalledTimes(1);
    inbox.formatRelativeTime = () => {
      throw new Error("another");
    };
    vi.advanceTimersByTime(MINUTE);
    vi.advanceTimersByTime(MINUTE);
    expect(times(inbox)).toEqual(["8m ago", "just now"]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it.each([
    ["undefined", undefined, 0],
    ["null", null, 0],
    ["a string", "short", 1],
    ["an object", {}, 1],
    ["NaN", Number.NaN, 1],
  ])("reads in its own words with %s for a formatter", (_name, value, warnings) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const inbox = formatted(value, two());
    vi.advanceTimersByTime(MINUTE);
    expect(times(inbox)).toEqual(["5m ago", "just now"]);
    expect(warn).toHaveBeenCalledTimes(warnings);
    warn.mockRestore();
  });
});
