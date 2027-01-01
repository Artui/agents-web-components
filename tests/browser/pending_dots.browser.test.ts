import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type LiveRun, liveRun } from "../helpers/live_run.js";

/** Where the dots are laid out, which only an engine can say: in view, and within a narrow panel. */

const RUN = { threadId: "t", runId: "r" };
const LONG = Array.from({ length: 60 }, (_, at) => `Line ${at}.`).join("\n\n");

const wait = async (ms: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
  await new Promise((resolve) => requestAnimationFrame(resolve));
};

function start(events: readonly unknown[], prepare?: (el: AgUiChat) => void): Promise<LiveRun> {
  return liveRun(
    (fetch) => vi.stubGlobal("fetch", fetch),
    () => wait(50),
    [{ type: "RUN_STARTED", ...RUN }, ...events],
    () => new Response("{}"),
    {},
    (el) => {
      el.style.cssText = "width: 240px; --ag-ui-height: 400px";
      prepare?.(el);
    },
  );
}

function rects({ el }: LiveRun, selector: string): { inner: DOMRect; list: DOMRect } {
  const root = el.shadowRoot as ShadowRoot;
  const inner = root.querySelector(selector);
  const list = root.querySelector(".messages");
  if (inner === null || list === null) {
    throw new Error(`expected ${selector} in the message list`);
  }
  return { inner: inner.getBoundingClientRect(), list: list.getBoundingClientRect() };
}

function expectInView(live: LiveRun, selector: string): void {
  const { inner, list } = rects(live, selector);
  expect(inner.height).toBeGreaterThan(0);
  expect(inner.top).toBeGreaterThanOrEqual(list.top);
  expect(inner.bottom).toBeLessThanOrEqual(list.bottom);
  expect(inner.left).toBeGreaterThanOrEqual(list.left);
  expect(inner.right).toBeLessThanOrEqual(list.right);
  const messages = live.el.shadowRoot?.querySelector(".messages") as HTMLElement;
  expect(messages.scrollHeight).toBeGreaterThan(messages.clientHeight);
  const below = messages.scrollHeight - messages.clientHeight - messages.scrollTop;
  expect(below).toBeLessThan(1);
}

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the dots at the foot of an answer longer than the panel", () => {
  it("are in view while a call that draws no card streams its arguments, and so is their line", async () => {
    const live = await start([
      { type: "TEXT_MESSAGE_START", messageId: "said", role: "assistant" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: "said", delta: LONG },
      { type: "TEXT_MESSAGE_END", messageId: "said" },
      { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "load_capability" },
    ]);
    await wait(400);
    expectInView(live, ".pending");

    await wait(30_000);
    expectInView(live, ".pending");
    expectInView(live, ".pending-quiet");
  });

  it("give way to the card of a call being written, which is in view, and come back with the line", async () => {
    const live = await start([
      { type: "TEXT_MESSAGE_START", messageId: "said", role: "assistant" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: "said", delta: LONG },
      { type: "TEXT_MESSAGE_END", messageId: "said" },
      { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "render_form" },
    ]);
    await wait(400);
    expectInView(live, ".tool-group");
    expect(live.el.shadowRoot?.querySelector(".pending")).toBeNull();

    await wait(30_000);
    expectInView(live, ".pending-quiet");
  });

  it("are in view with their line under a call that hangs", async () => {
    const live = await start([
      { type: "TEXT_MESSAGE_START", messageId: "said", role: "assistant" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: "said", delta: LONG },
      { type: "TEXT_MESSAGE_END", messageId: "said" },
      { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "render_form" },
      { type: "TOOL_CALL_ARGS", toolCallId: "c1", delta: "{}" },
      { type: "TOOL_CALL_END", toolCallId: "c1" },
    ]);
    await wait(30_100);

    expectInView(live, ".tool-group");
    expectInView(live, ".pending");
    expectInView(live, ".pending-quiet");
  });

  it("are in view under an activity taller than the panel", async () => {
    const live = await start([], (el) => {
      el.registerActivityRenderer({
        type: "form",
        render: () => {
          const form = document.createElement("div");
          form.style.height = "900px";
          return form;
        },
      });
    });
    await live.stream([
      { type: "ACTIVITY_SNAPSHOT", messageId: "a1", activityType: "form", content: { fields: 1 } },
    ]);

    expectInView(live, ".pending");
  });
});

describe("the line beside the dots", () => {
  it.each(["ltr", "rtl"] as const)("stands as far from them when read %s", async (direction) => {
    const live = await start(
      [{ type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "render_form" }],
      (el) => {
        el.dir = direction;
      },
    );
    await wait(30_400);
    const root = live.el.shadowRoot as ShadowRoot;
    const dots = root.querySelectorAll(".pending .pending-dot");
    const dot = (dots[dots.length - 1] as Element).getBoundingClientRect();
    const line = (root.querySelector(".pending-quiet") as Element).getBoundingClientRect();
    const gap = direction === "ltr" ? line.left - dot.right : dot.left - line.right;

    // The row's own gap of 4px and the line's 6px.
    expect(gap).toBeCloseTo(10, 1);
  });
});
