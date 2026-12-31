import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/** How a send comes to nothing: each draws the failed bubble by a route of its own. */
type Failure = "run-error" | "server-error" | "offline" | "half-answer";

const THEMES = ["", "quiet", "soft", "ledger", "classic", "code", "a-hosts-own"] as const;
const SCHEMES = ["light", "dark"] as const;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sse(events: readonly Record<string, unknown>[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function answer(failure: Failure): Response {
  if (failure === "offline") {
    throw new TypeError("Failed to fetch");
  }
  if (failure === "server-error") {
    return json({}, 500);
  }
  const half =
    failure === "half-answer"
      ? [
          { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
          { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: "The first half of an answer" },
        ]
      : [];
  return sse([
    { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
    ...half,
    { type: "RUN_ERROR", message: "boom", code: "timed_out" },
  ]);
}

async function fail(
  failure: Failure,
  { theme = "", width = 375, setUp = (_el: AgUiChat): void => {} } = {},
): Promise<HTMLElement> {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.body === undefined ? json({ runs: [] }) : answer(failure),
    ),
  );
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("theme", theme);
  el.style.width = `${width}px`;
  el.style.height = "640px";
  setUp(el);
  document.body.appendChild(el);
  await el.sendMessage("go");
  return await vi.waitFor(() => {
    const bubble = el.shadowRoot?.querySelector<HTMLElement>(".message--failed");
    expect(bubble?.querySelector("svg")).toBeTruthy();
    return bubble as HTMLElement;
  });
}

/** The rectangle of each line of the words, from the first text the bubble holds. */
function lines(bubble: HTMLElement): DOMRect[] {
  const words = bubble.querySelector(".message-failed-text") as HTMLElement;
  const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
  let text = walker.nextNode();
  while (text !== null && text.textContent?.trim() === "") {
    text = walker.nextNode();
  }
  const range = document.createRange();
  range.selectNodeContents(text as Node);
  return [...range.getClientRects()];
}

const mark = (bubble: HTMLElement): DOMRect =>
  (bubble.querySelector(".message-failed-icon svg") as SVGElement).getBoundingClientRect();

/** How far the mark's middle is below the middle of the first line. */
function offset(bubble: HTMLElement): number {
  const [first] = lines(bubble) as [DOMRect];
  const box = mark(bubble);
  return box.top + box.height / 2 - (first.top + first.height / 2);
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("the mark of a failed bubble", () => {
  for (const theme of THEMES) {
    for (const scheme of SCHEMES) {
      const named = `${theme} ${scheme}`.trim();

      it(`is centred on a single line: ${named}`, async () => {
        const bubble = await fail("run-error", {
          theme: named,
          setUp: (el) => {
            el.formatRunError = () => "Signed out.";
          },
        });
        expect(lines(bubble)).toHaveLength(1);
        expect(Math.abs(offset(bubble))).toBeLessThanOrEqual(1);
      });

      it(`is centred on the first of several lines: ${named}`, async () => {
        const bubble = await fail("server-error", {
          theme: named,
          setUp: (el) => {
            // Long enough to wrap in any platform's font.
            el.formatRunError = () => "The server ran into a problem. ".repeat(4);
          },
        });
        expect(lines(bubble).length).toBeGreaterThan(1);
        expect(Math.abs(offset(bubble))).toBeLessThanOrEqual(1);
      });
    }

    it(`is centred under a half-finished answer: ${theme || "default"}`, async () => {
      const bubble = await fail("half-answer", { theme });
      expect(bubble.previousElementSibling).not.toBeNull();
      expect(Math.abs(offset(bubble))).toBeLessThanOrEqual(1);
    });

    it(`is centred in a larger font and line height of the host's: ${theme || "default"}`, async () => {
      const sheet = document.createElement("style");
      sheet.textContent = `${ELEMENT_TAG}::part(message-failed) { font-size: 28px; line-height: 2; }`;
      document.body.appendChild(sheet);
      const bubble = await fail("server-error", { theme });
      expect(lines(bubble).length).toBeGreaterThan(1);
      expect(Math.abs(offset(bubble))).toBeLessThanOrEqual(1);
    });
  }

  it("is centred on a failure to reach the server", async () => {
    const bubble = await fail("offline");
    expect(Math.abs(offset(bubble))).toBeLessThanOrEqual(1);
  });

  it("is centred on a host's node that starts with no paragraph", async () => {
    const bubble = await fail("run-error", {
      setUp: (el) => {
        el.formatRunError = () => {
          const node = document.createElement("div");
          node.textContent = "Signed out.";
          return node;
        };
      },
    });
    expect(Math.abs(offset(bubble))).toBeLessThanOrEqual(1);
  });

  it("is centred at a glyph size the host enlarged past the line", async () => {
    const bubble = await fail("server-error", {
      setUp: (el) => {
        el.style.setProperty("--ag-ui-glyph-size", "40px");
      },
    });
    expect(mark(bubble).height).toBe(40);
    expect(Math.abs(offset(bubble))).toBeLessThanOrEqual(1);
  });

  it("leaves the words where their own margin puts them", async () => {
    const bubble = await fail("server-error");
    const words = bubble.querySelector(".message-failed-text") as HTMLElement;
    expect(words.getBoundingClientRect().top).toBeCloseTo(bubble.getBoundingClientRect().top, 1);
  });
});
