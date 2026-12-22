/**
 * A child's report as drawn: its markdown, what the sanitiser leaves of it, and
 * the cut a long one gets.
 *
 * Here rather than under happy-dom because both halves need a browser: DOMPurify
 * does nothing there, and nothing there has a height. Every card is drawn by the
 * real chat from the producer's recorded frames, with only `task.body` swapped,
 * by both routes: a run's enqueued-messages activity, and a stored thread.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type {
  ClientConversationStore,
  NavigationCheckpoint,
  ThreadMeta,
} from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import fixture from "../fixtures/report_frame.json";

const MARKDOWN = [
  "### Findings",
  "",
  "All **four** suppliers are registered.",
  "",
  "| Supplier | Registered |",
  "| --- | --- |",
  "| Northwind | yes |",
].join("\n");
const LONG = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} of the report.`).join("\n\n");
/** Three lines wide, and well past the cut in a narrow panel. */
const WRAPS = "a few words that wrap ".repeat(14);
const LINKED = `[near](https://example.com/near)\n\n${LONG}\n\n[far](https://example.com/far)\n\n${LONG}`;

type Bodies = { readonly report?: string; readonly question?: string };

/** The recorded report frame, as text, with its two plain bodies swapped. */
function swapped(recorded: string, { report, question }: Bodies): string {
  const quoted = (text: string): string => `"body":${JSON.stringify(text)}`;
  return recorded
    .replaceAll('"body":"all done"', () => quoted(report ?? "all done"))
    .replaceAll('"body":"which one?"', () => quoted(question ?? "which one?"));
}

function store(seed: readonly Message[]): ClientConversationStore {
  let saved = seed;
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(saved.length === 0 ? null : saved),
    saveMessages: (_id: string, messages: readonly Message[]): void => {
      saved = [...messages];
    },
    loadCheckpoint: (): NavigationCheckpoint | null => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: (): Promise<readonly ThreadMeta[]> => Promise.resolve([]),
    renameThread: () => {},
  };
}

/** Past the timers a load takes, then two frames: one to measure, one to show it. */
async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  for (let i = 0; i < 2; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

interface Mounting {
  readonly width?: string;
  readonly allowImages?: boolean;
  readonly before?: (el: AgUiChat) => void;
}

async function mount(seed: readonly Message[], options: Mounting = {}): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.style.setProperty("--ag-ui-width", options.width ?? "380px");
  el.style.setProperty("--ag-ui-height", "600px");
  el.allowImages = options.allowImages ?? false;
  el.conversationStore = store(seed);
  options.before?.(el);
  document.body.append(el);
  await settle();
  return el;
}

const reloaded = (bodies: Bodies, options?: Mounting): Promise<AgUiChat> =>
  mount(JSON.parse(swapped(JSON.stringify(fixture.replayed), bodies)) as Message[], options);

async function live(bodies: Bodies, options?: Mounting): Promise<AgUiChat> {
  const body = swapped(fixture.delivered.sse, bodies);
  const headers = { "Content-Type": "text/event-stream" };
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(body, { status: 200, headers }))),
  );
  const el = await mount([], options);
  await el.sendMessage("hi");
  await settle();
  return el;
}

function find<T extends HTMLElement = HTMLElement>(el: AgUiChat, selector: string): T {
  const found = el.shadowRoot?.querySelector<T>(selector);
  if (found === null || found === undefined) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

const REPORT = '.child-report[data-origin="task_output"]';
const QUESTION = '.child-report[data-origin="task_question"]';
const report = (el: AgUiChat): HTMLElement => find(el, `${REPORT} .child-report-body`);
const card = (el: AgUiChat): HTMLElement => find(el, REPORT);
const button = (el: AgUiChat): HTMLButtonElement =>
  find<HTMLButtonElement>(el, `${REPORT} [part="child-report-toggle"]`);
const list = (el: AgUiChat): HTMLElement => find(el, ".messages");
const top = (node: Element): number => node.getBoundingClientRect().top;
const fromFoot = (el: AgUiChat): number =>
  list(el).scrollHeight - list(el).scrollTop - list(el).clientHeight;

/** Whether `node` is on screen: inside the list, and inside the card. */
function inSight(el: AgUiChat, node: Element): boolean {
  const box = node.getBoundingClientRect();
  return [list(el), card(el)].every((frame) => {
    const outer = frame.getBoundingClientRect();
    return box.top >= outer.top - 1 && box.bottom <= outer.bottom + 1;
  });
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each([
  ["live", live],
  ["after a reload", reloaded],
])("a report's markdown, %s", (_route, draw) => {
  it("draws a heading, bold text and a table, and a question the same way", async () => {
    const el = await draw({ report: MARKDOWN, question: "Which **one**?" });

    expect(report(el).querySelector("h3")?.textContent).toBe("Findings");
    expect(report(el).querySelector("strong")?.textContent).toBe("four");
    expect(report(el).querySelectorAll("td")).toHaveLength(2);
    expect(report(el).textContent).not.toMatch(/###|\*\*|\|/);
    expect(getComputedStyle(report(el)).whiteSpace).toBe("normal");
    expect(find(el, `${QUESTION} strong`).textContent).toBe("one");
  });

  it("runs no script and follows no javascript: link", async () => {
    const ran = vi.fn();
    vi.stubGlobal("ran", ran);
    const el = await draw({
      report: [
        "<script>ran()</script>",
        '<img src="x:" onerror="ran()">',
        '<iframe srcdoc="<script>parent.ran()</script>"></iframe>',
        '<span class="approval-btn" onclick="ran()">Approve</span>',
        "[press](javascript:ran())",
      ].join("\n\n"),
    });

    const link = [...report(el).querySelectorAll("a")].find((a) => a.textContent === "press");
    expect(link).toBeDefined();
    link?.click();
    report(el).querySelector("span")?.click();
    await settle();

    expect(link?.hasAttribute("href")).toBe(false);
    expect(report(el).querySelector("script, img, iframe, [onclick], [class]")).toBeNull();
    expect(ran).not.toHaveBeenCalled();
  });

  it("draws an image only for an element with allowImages, as an answer does", async () => {
    const body = "![dot](data:image/gif;base64,R0lGODlhAQABAAAAACw=)";

    expect(report(await draw({ report: body })).querySelector("img")).toBeNull();
    document.body.replaceChildren();
    const allowed = await draw({ report: body }, { allowImages: true });
    expect(report(allowed).querySelector("img")?.alt).toBe("dot");
  });

  it("gives a body the markup an answer with the same text gets, copy button included", async () => {
    const body = `${MARKDOWN}\n\n\`\`\`js\nconst a = 1;\n\`\`\`\n\n[a link](https://example.com/)`;
    const el = await draw({ report: body });
    const answer = el.appendMessage("assistant", body);

    expect(report(el).querySelector("pre .code-copy")).not.toBeNull();
    expect(report(el).innerHTML).toBe(answer.innerHTML);
  });
});

describe("a table in a report", () => {
  it("scrolls in its own box and keeps its words whole", async () => {
    const cells = Array.from({ length: 8 }, (_, i) => `Heading${i}`);
    const row = (values: readonly string[]): string => `| ${values.join(" | ")} |`;
    const el = await reloaded({
      report: [row(cells), row(cells.map(() => "---")), row(cells)].join("\n"),
    });
    const table = report(el).querySelector("table") as HTMLElement;
    const line = Number.parseFloat(getComputedStyle(table).fontSize) * 1.4;

    expect(table.scrollWidth).toBeGreaterThan(table.clientWidth);
    expect(list(el).scrollWidth).toBeLessThanOrEqual(list(el).clientWidth);
    for (const cell of table.querySelectorAll<HTMLElement>("th, td")) {
      expect(cell.offsetHeight).toBeLessThan(line * 2);
    }
  });
});

describe("the cut on a long report", () => {
  it.each([
    ["live", live],
    ["after a reload", reloaded],
  ])("is there %s, and opens and closes by keyboard, saying which it is", async (_route, draw) => {
    const el = await draw({ report: LONG });
    const toggle = button(el);
    const view = report(el).parentElement as HTMLElement;
    const cut = view.offsetHeight;

    expect(toggle.hidden).toBe(false);
    expect(toggle.textContent).toBe("Show more");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(cut).toBeLessThan(report(el).offsetHeight / 2);
    // The title and the link stay outside what is cut.
    expect(view.querySelector(".child-report-title, .child-report-link")).toBeNull();

    toggle.focus();
    await userEvent.keyboard("{Enter}");
    expect(toggle.textContent).toBe("Show less");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(view.offsetHeight).toBe(report(el).offsetHeight);

    await userEvent.keyboard(" ");
    expect(toggle.textContent).toBe("Show more");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(view.offsetHeight).toBe(cut);
  });

  it("is not on a short report, nor on a question however long", async () => {
    const el = await reloaded({ report: MARKDOWN.slice(0, 60), question: LONG });
    const question = find(el, `${QUESTION} .child-report-body`);

    expect(button(el).hidden).toBe(true);
    expect(getComputedStyle(button(el)).display).toBe("none");
    expect(getComputedStyle(report(el).parentElement as Element).maskImage).toBe("none");
    expect(find(el, QUESTION).querySelector(".child-report-toggle")).toBeNull();
    expect(find(el, QUESTION).offsetHeight).toBeGreaterThan(question.offsetHeight);
  });

  it("keeps the button inside the card at 240px", async () => {
    const el = await reloaded({ report: LONG }, { width: "240px" });
    const box = button(el).getBoundingClientRect();
    const frame = card(el).getBoundingClientRect();

    expect(box.width).toBeGreaterThan(0);
    expect(box.left).toBeGreaterThanOrEqual(frame.left);
    expect(box.right).toBeLessThanOrEqual(frame.right);
  });
});

describe("a report whose height changes after it is drawn", () => {
  it("gains and loses the button with the panel's width", async () => {
    const el = await reloaded({ report: WRAPS }, { width: "900px" });
    expect(button(el).hidden).toBe(true);

    el.style.setProperty("--ag-ui-width", "240px");
    await settle();
    expect(button(el).hidden).toBe(false);

    el.style.setProperty("--ag-ui-width", "900px");
    await settle();
    expect(button(el).hidden).toBe(true);
  });

  it("stays open through a width where it needs no button", async () => {
    const el = await reloaded({ report: WRAPS }, { width: "240px" });
    button(el).click();

    el.style.setProperty("--ag-ui-width", "900px");
    await settle();
    expect(button(el).hidden).toBe(true);

    el.style.setProperty("--ag-ui-width", "240px");
    await settle();
    expect(button(el).hidden).toBe(false);
    expect(button(el).getAttribute("aria-expanded")).toBe("true");
    expect(report(el).parentElement?.offsetHeight).toBe(report(el).offsetHeight);
  });

  it("is measured when a hidden panel is first shown, and stays open through the next hiding", async () => {
    const hide = (el: AgUiChat): void => el.style.setProperty("display", "none", "important");
    const el = await reloaded({ report: LONG }, { before: hide });
    expect(button(el).hidden).toBe(true);

    el.style.removeProperty("display");
    await settle();
    expect(button(el).hidden).toBe(false);

    button(el).click();
    hide(el);
    await settle();
    el.style.removeProperty("display");
    await settle();
    expect(button(el).hidden).toBe(false);
    expect(button(el).getAttribute("aria-expanded")).toBe("true");
  });

  it("gains the button when what it holds grows behind the cut", async () => {
    const el = await reloaded({ report: "One line." });
    const late = document.createElement("div");
    late.style.height = "400px";
    report(el).append(late);
    await settle();

    expect(button(el).hidden).toBe(false);
  });
});

describe("what the cut hides", () => {
  const link = (el: AgUiChat, name: string): HTMLElement =>
    find(el, `${REPORT} a[href$="/${name}"]`);

  it("opens for a link past it that takes focus, which is then in sight", async () => {
    const el = await reloaded({ report: LINKED });
    link(el, "near").focus();
    expect(button(el).getAttribute("aria-expanded")).toBe("false");

    await userEvent.keyboard("{Tab}");
    await settle();

    expect(el.shadowRoot?.activeElement).toBe(link(el, "far"));
    expect(button(el).getAttribute("aria-expanded")).toBe("true");
    expect(inSight(el, link(el, "far"))).toBe(true);
  });

  it("opens for a link in the fade, which no scroll would reveal", async () => {
    const above = "A line.\n\n".repeat(5);
    const el = await reloaded({ report: `${above}[faded](https://example.com/faded)\n\n${LONG}` });
    const view = report(el).parentElement as HTMLElement;
    const { bottom } = link(el, "faded").getBoundingClientRect();
    expect(bottom).toBeLessThan(view.getBoundingClientRect().bottom);

    link(el, "faded").focus();

    expect(button(el).getAttribute("aria-expanded")).toBe("true");
  });

  it("leaves an open report, and one with nothing cut, as they are on focus", async () => {
    const el = await reloaded({ report: "[near](https://example.com/near)" });
    link(el, "near").focus();
    expect(button(el).getAttribute("aria-expanded")).toBe("false");

    document.body.replaceChildren();
    const long = await reloaded({ report: LINKED });
    button(long).click();
    link(long, "far").focus();
    expect(button(long).getAttribute("aria-expanded")).toBe("true");
  });

  it("opens where it stands when the browser scrolls to something past it", async () => {
    const el = await reloaded({ report: LONG });
    list(el).scrollTop = top(card(el)) - top(list(el)) + list(el).scrollTop - 40;
    const view = report(el).parentElement as HTMLElement;
    const match = report(el).children[12] as HTMLElement;
    view.scrollTop = 300;
    const seen = top(match);
    await settle();

    expect(button(el).getAttribute("aria-expanded")).toBe("true");
    expect(view.scrollTop).toBe(0);
    expect(Math.abs(top(match) - seen)).toBeLessThan(2);
  });
});

describe("the reader's place", () => {
  it("is at the foot once drawn, holds the report's top on opening, and stays on closing", async () => {
    const el = await reloaded({ report: LONG });
    expect(list(el).scrollHeight).toBeGreaterThan(list(el).clientHeight - 1);
    expect(fromFoot(el)).toBeLessThanOrEqual(1);
    const title = find(el, `${REPORT} .child-report-title`);
    const titled = top(title);

    await userEvent.click(button(el));
    await settle();
    expect(button(el).getAttribute("aria-expanded")).toBe("true");
    expect(Math.abs(top(title) - titled)).toBeLessThan(2);

    list(el).scrollTop = list(el).scrollHeight;
    await settle();
    await userEvent.click(button(el));
    await settle();
    expect(button(el).getAttribute("aria-expanded")).toBe("false");
    expect(fromFoot(el)).toBeLessThanOrEqual(1);
  });

  it("is not thrown to the foot by a message that follows the opening at once", async () => {
    const el = await reloaded({ report: LONG });
    const title = find(el, `${REPORT} .child-report-title`);
    const titled = top(title);

    button(el).click();
    el.appendMessage("assistant", "And one more thing.");
    await settle();

    expect(Math.abs(top(title) - titled)).toBeLessThan(2);
  });

  it("holds the report's top on opening and the button on closing, away from the foot", async () => {
    const el = await reloaded({ report: LONG, question: LONG });
    list(el).scrollTop = 0;
    await settle();
    const title = find(el, `${REPORT} .child-report-title`);
    const titled = top(title);

    button(el).click();
    await settle();
    expect(Math.abs(top(title) - titled)).toBeLessThan(2);

    list(el).scrollTop += top(button(el)) - top(list(el)) - 200;
    await settle();
    const pressed = top(button(el));
    button(el).click();
    await settle();
    expect(Math.abs(top(button(el)) - pressed)).toBeLessThan(2);
  });

  it("holds the report's top when the button appears away from the foot", async () => {
    const el = await reloaded({ report: "One line.", question: LONG });
    list(el).scrollTop = 0;
    await settle();
    const titled = top(card(el));
    const late = document.createElement("div");
    late.style.height = "400px";
    report(el).append(late);
    await settle();

    expect(button(el).hidden).toBe(false);
    expect(Math.abs(top(card(el)) - titled)).toBeLessThan(2);
  });
});

/** A way a host or the chat takes the transcript off screen, and brings it back. */
interface Hiding {
  readonly mounting?: Mounting;
  readonly hide: (el: AgUiChat) => Promise<void>;
  readonly show: (el: AgUiChat) => Promise<void>;
}

const BY_THE_HOST: Hiding = {
  hide: async (el) => {
    el.style.display = "none";
    await settle();
  },
  show: async (el) => {
    el.style.display = "";
    await settle();
  },
};

const BY_A_PANEL: Hiding = {
  mounting: {
    before: (el) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ routines: [] })),
      );
      el.setAttribute("data-routines-url", "/agent/routines/");
    },
  },
  hide: async (el) => {
    el.openRoutines();
    await expect.poll(() => list(el).clientHeight).toBe(0);
    await settle();
  },
  show: async (el) => {
    el.closeRoutines();
    await settle();
  },
};

describe.each([
  ["by the host", BY_THE_HOST],
  ["behind a full-panel view", BY_A_PANEL],
])("the reader's place in a transcript hidden %s", (_how, { mounting, hide, show }) => {
  async function drawn(): Promise<AgUiChat> {
    const el = await reloaded({ report: LONG }, mounting);
    for (let i = 0; i < 12; i += 1) {
      el.appendMessage("assistant", `Later message ${i}.`);
    }
    await settle();
    return el;
  }

  it("is kept for a reader who had scrolled up, whom a later message does not move", async () => {
    const el = await drawn();
    list(el).scrollTop = 60;
    await settle();

    await hide(el);
    await show(el);
    expect(button(el).hidden).toBe(false);
    expect(list(el).scrollTop).toBe(60);

    el.appendMessage("assistant", "And one more thing.");
    await settle();
    expect(list(el).scrollTop).toBe(60);
  });

  it("is still the foot for a reader who was there, who goes on following", async () => {
    const el = await drawn();
    expect(fromFoot(el)).toBeLessThanOrEqual(1);

    await hide(el);
    await show(el);
    expect(fromFoot(el)).toBeLessThanOrEqual(1);

    el.appendMessage("assistant", "And one more thing.");
    await settle();
    expect(fromFoot(el)).toBeLessThanOrEqual(1);
  });
});

describe("the observer behind the cut", () => {
  /** The observers watching a report's body, and whether each was let go. */
  function watched(): { readonly letGo: () => boolean[] } {
    const bodies = new Set<ResizeObserver>();
    const gone = new Set<ResizeObserver>();
    const { observe, disconnect } = ResizeObserver.prototype;
    vi.spyOn(ResizeObserver.prototype, "observe").mockImplementation(function (
      this: ResizeObserver,
      target: Element,
      options?: ResizeObserverOptions,
    ) {
      if (target.classList.contains("child-report-body")) {
        bodies.add(this);
      }
      observe.call(this, target, options);
    });
    vi.spyOn(ResizeObserver.prototype, "disconnect").mockImplementation(function (
      this: ResizeObserver,
    ) {
      gone.add(this);
      disconnect.call(this);
    });
    return { letGo: () => [...bodies].map((observer) => gone.has(observer)) };
  }

  it("is let go of when the card leaves the document, and a remount draws its own", async () => {
    const observers = watched();
    const el = await reloaded({ report: LONG });
    expect(observers.letGo()).toEqual([false]);

    el.remove();
    await settle();
    expect(observers.letGo()).toEqual([true]);

    document.body.append(el);
    await settle();
    expect(observers.letGo()).toEqual([true, false]);
    expect(button(el).hidden).toBe(false);
  });
});
