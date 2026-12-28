/**
 * Stop on a sub-agent's folded row, laid out by a real browser: beside the head
 * and inside the row at the narrow end, gone when hidden, and drawn once.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type LiveRun, liveRun } from "../helpers/live_run.js";
import {
  accepted,
  cutAt,
  refused,
  type StopEvent,
  stopEvents,
} from "../helpers/subagent_stop_fixture.js";
import { taskRun } from "../helpers/task_control_fixture.js";

defineChat();

const BEFORE = cutAt("plain", "stop_requested")[0];

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

async function run(
  width: string,
  events: readonly StopEvent[] = BEFORE,
  answer: () => Response = () => accepted("plain"),
): Promise<LiveRun> {
  const live = await liveRun((fetch) => vi.stubGlobal("fetch", fetch), settle, events, answer, {
    "data-threads-url": "/agent/threads/",
    style: `width: ${width}`,
  });
  await expect.poll(() => live.el.shadowRoot?.querySelector(".subagent") ?? null).not.toBeNull();
  return live;
}

function one<T extends HTMLElement = HTMLElement>(el: AgUiChat, selector: string): T {
  const found = el.shadowRoot?.querySelector<T>(selector) ?? null;
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

/** The same run with the sub-agent renamed to something long, unbroken or not. */
function named(agent: string): readonly StopEvent[] {
  return JSON.parse(JSON.stringify(BEFORE).replaceAll("researcher", agent)) as StopEvent[];
}

/** Assert `inner` lies inside `outer`, left to right. */
function inside(inner: DOMRect, outer: DOMRect, what: string): void {
  expect(inner.width, what).toBeGreaterThan(0);
  expect(inner.left, what).toBeGreaterThanOrEqual(outer.left - 0.5);
  expect(inner.right, what).toBeLessThanOrEqual(outer.right + 0.5);
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  for (const el of document.querySelectorAll(ELEMENT_TAG)) {
    el.remove();
  }
  vi.unstubAllGlobals();
});

describe("Stop on the folded row (real browser)", () => {
  for (const theme of [null, "soft", "ledger"]) {
    for (const agent of ["researcher", "settlement-passages-researcher-for-2024"]) {
      it(`stays inside the row at 240px, for ${agent} in the ${theme ?? "default"} theme`, async () => {
        const { el } = await run("240px", named(agent));
        if (theme !== null) {
          el.setAttribute("theme", theme);
        }
        const group = one(el, ".tool-group").getBoundingClientRect();
        const messages = one(el, ".messages");
        const head = one(el, ".tool-group-head").getBoundingClientRect();
        const stop = one(el, ".tool-group-stop").getBoundingClientRect();

        inside(stop, group, "stop in the group");
        inside(stop, messages.getBoundingClientRect(), "stop in the transcript");
        expect(head.right).toBeLessThanOrEqual(stop.left);
        for (const child of el.shadowRoot?.querySelectorAll(".tool-group-head > *") ?? []) {
          const rect = child.getBoundingClientRect();
          if (rect.width > 0) {
            inside(rect, head, child.className);
          }
        }
        expect(messages.scrollWidth).toBeLessThanOrEqual(messages.clientWidth);
        // The mark alone, and a target a finger can hit.
        expect(stop.width).toBeGreaterThanOrEqual(24);
        expect(stop.width).toBeLessThan(30);
        expect(stop.height).toBeGreaterThanOrEqual(24);
        expect(stop.height).toBeLessThan(30);
      });
    }
  }

  for (const theme of [null, "soft", "ledger"]) {
    for (const agent of ["researcher", "settlement-passages-researcher-for-2024"]) {
      it(`fits a note naming ${agent} beside the running step, ${theme ?? "default"} theme`, async () => {
        const task = taskRun("cancelled");
        const settled = task.findIndex((event) => event["type"] === "TOOL_CALL_RESULT");
        const events = [
          ...task.slice(0, settled + 1),
          { type: "TOOL_CALL_START", toolCallId: "search-1", toolCallName: "search_orders" },
          { type: "TOOL_CALL_END", toolCallId: "search-1" },
        ];
        const { el } = await run(
          "240px",
          JSON.parse(JSON.stringify(events).replaceAll("researcher", agent)) as StopEvent[],
        );
        if (theme !== null) {
          el.setAttribute("theme", theme);
        }
        expect(one(el, ".tool-group-meta").textContent).toBe(`Search ordersDelegated to ${agent}`);

        const group = one(el, ".tool-group").getBoundingClientRect();
        const messages = one(el, ".messages");
        const head = one(el, ".tool-group-head").getBoundingClientRect();
        const stop = one(el, ".tool-group-stop").getBoundingClientRect();
        inside(stop, group, "stop in the group");
        inside(stop, messages.getBoundingClientRect(), "stop in the transcript");
        expect(head.right).toBeLessThanOrEqual(stop.left);
        for (const note of el.shadowRoot?.querySelectorAll(".tool-group-note") ?? []) {
          for (const line of note.getClientRects()) {
            inside(line, head, "a note");
          }
        }
        expect(messages.scrollWidth).toBeLessThanOrEqual(messages.clientWidth);
        expect(stop.width).toBeGreaterThanOrEqual(24);
        expect(stop.width).toBeLessThan(30);
        expect(stop.height).toBeGreaterThanOrEqual(24);
        expect(stop.height).toBeLessThan(30);
      });
    }
  }

  it("centres the mark in its target, in the danger ink", async () => {
    const { el } = await run("470px");
    const button = one(el, ".tool-group-stop");
    const glyph = one(el, ".tool-group-stop-icon").querySelector("svg") as SVGElement;
    const outer = button.getBoundingClientRect();
    const inner = glyph.getBoundingClientRect();

    expect(inner.width).toBeGreaterThanOrEqual(16);
    expect(inner.width).toBeCloseTo(inner.height, 1);
    expect(inner.left - outer.left).toBeCloseTo(outer.right - inner.right, 0);
    expect(inner.top - outer.top).toBeCloseTo(outer.bottom - inner.bottom, 0);
    expect(getComputedStyle(glyph).fill).toBe(getComputedStyle(button).color);
  });

  it("outlines Stop in the danger ink, on the folded row and in the delegation", async () => {
    const { el } = await run("470px");
    const probe = document.createElement("span");
    probe.style.color = "var(--_danger)";
    el.shadowRoot?.append(probe);
    const danger = getComputedStyle(probe).color;
    probe.remove();

    for (const selector of [".tool-group-stop", ".subagent-stop"]) {
      const { borderTopWidth, borderTopStyle, borderTopColor } = getComputedStyle(
        one(el, selector),
      );
      expect([borderTopWidth, borderTopStyle, borderTopColor], selector).toEqual([
        "1px",
        "solid",
        danger,
      ]);
    }
  });

  it("keeps the mark visible in forced colours", async () => {
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "forced-colors", value: "active" }],
    });
    try {
      const { el } = await run("470px");
      expect(matchMedia("(forced-colors: active)").matches).toBe(true);
      const button = one(el, ".tool-group-stop");
      const glyph = one(el, ".tool-group-stop-icon").querySelector("svg") as SVGElement;

      expect(getComputedStyle(glyph).fill).toBe(getComputedStyle(button).color);
      expect(getComputedStyle(glyph).fill).not.toBe(getComputedStyle(button).backgroundColor);
    } finally {
      await cdp().send("Emulation.setEmulatedMedia", { features: [] });
    }
  });

  it("does not make the row taller than the head beside it", async () => {
    const { el } = await run("470px");
    const bar = one(el, ".tool-group-bar").getBoundingClientRect();
    expect(bar.height).toBeCloseTo(one(el, ".tool-group-head").getBoundingClientRect().height, 0);
  });

  it("takes no room once the stream says a stop was requested", async () => {
    const { el, stream } = await run("470px");
    expect(one(el, ".tool-group-stop").checkVisibility()).toBe(true);
    expect(getComputedStyle(one(el, ".tool-group-stop-error")).display).toBe("none");
    await stream(cutAt("plain", "stop_requested")[1].slice(0, 1));

    expect(one(el, ".tool-group-stop").getBoundingClientRect().width).toBe(0);
    expect(getComputedStyle(one(el, ".subagent-stop")).display).toBe("none");
  });

  it("shows a refusal under the row, inside it at 240px", async () => {
    const live = await run("240px", BEFORE, () => refused("notLiveHere"));
    one(live.el, ".tool-group-stop").click();
    await live.settle();
    const error = one(live.el, ".tool-group-stop-error").getBoundingClientRect();

    inside(error, one(live.el, ".tool-group").getBoundingClientRect(), "refusal");
    expect(error.top).toBeGreaterThanOrEqual(
      one(live.el, ".tool-group-stop").getBoundingClientRect().bottom,
    );
  });

  it("is the panel's alone once the row is opened, and the row's again when folded", async () => {
    const { el } = await run("240px");
    const seen = () => [
      one(el, ".tool-group-stop").checkVisibility(),
      one(el, ".subagent-stop").checkVisibility(),
    ];
    expect(seen()).toEqual([true, false]);
    one(el, ".tool-group-head").click();
    expect(seen()).toEqual([false, true]);
    inside(
      one(el, ".subagent-stop").getBoundingClientRect(),
      one(el, ".tool-call").getBoundingClientRect(),
      "the panel's stop",
    );
    one(el, ".tool-group-head").click();
    expect(seen()).toEqual([true, false]);
  });

  it("leaves a card mode with the panel's Stop and no row", async () => {
    const { el } = await run("470px");
    el.setAttribute("data-tool-display", "compact");

    expect(getComputedStyle(one(el, ".tool-group-bar")).display).toBe("none");
    expect(one(el, ".tool-group-stop").checkVisibility()).toBe(false);
    expect(one(el, ".subagent-stop").checkVisibility()).toBe(true);
  });

  it("goes from the panel too when the run ends under the delegation", async () => {
    const { el, end } = await run("470px");
    one(el, ".tool-group-head").click();
    await end();

    expect(one(el, ".tool-call").getAttribute("data-status")).toBe("interrupted");
    expect(one(el, ".subagent-stop").checkVisibility()).toBe(false);
  });

  it("is not there after a run that finished", async () => {
    const { el } = await run("470px", stopEvents("plain"));

    expect(one(el, ".tool-group-stop").checkVisibility()).toBe(false);
  });
});

/** Let the browser run its own fix-up of focus left on a control it can no longer hold. */
async function painted(): Promise<void> {
  for (let i = 0; i < 2; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

describe("Stop keeps the keyboard's place (real browser)", () => {
  const focused = (el: AgUiChat) => el.shadowRoot?.activeElement ?? null;

  /** Press the Stop `selector` names with it focused, as Enter would. */
  async function press(live: LiveRun, selector: string): Promise<HTMLButtonElement> {
    const button = one<HTMLButtonElement>(live.el, selector);
    button.focus();
    expect(focused(live.el)).toBe(button);
    button.click();
    await painted();
    await live.settle();
    await painted();
    return button;
  }

  /** The plain run with its delegation opened, so the panel's Stop is the one drawn. */
  async function opened(
    events: readonly StopEvent[] = BEFORE,
    answer?: () => Response,
  ): Promise<LiveRun> {
    const live = await run("470px", events, answer);
    one(live.el, ".tool-group-head").click();
    return live;
  }

  /** The run before the child called any tool, where the panel's row is no control yet. */
  const beforeAnyStep = (): readonly StopEvent[] =>
    BEFORE.slice(
      0,
      BEFORE.findIndex((event) => (event["value"] as { tool?: unknown } | undefined)?.tool != null),
    );

  for (const selector of [".tool-group-stop", ".subagent-stop"]) {
    it(`stays on ${selector} while sending, looking disabled, and after a refusal`, async () => {
      let answer: (response: Response) => void = () => {};
      const pending = () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }) as unknown as Response;
      const live =
        selector === ".tool-group-stop"
          ? await run("470px", BEFORE, pending)
          : await opened(BEFORE, pending);
      const button = await press(live, selector);

      expect(focused(live.el)).toBe(button);
      expect(button.getAttribute("aria-disabled")).toBe("true");
      expect(getComputedStyle(button).opacity).toBe("0.6");
      expect(getComputedStyle(button).cursor).toBe("default");

      answer(refused("notLiveHere"));
      await live.settle();
      await painted();
      expect(focused(live.el)).toBe(button);
      expect(button.hasAttribute("aria-disabled")).toBe(false);
      expect(getComputedStyle(button).opacity).toBe("1");
    });
  }

  it("moves from the row's Stop to the row's head once the stop is requested", async () => {
    const live = await run("470px");
    await press(live, ".tool-group-stop");
    await live.stream(cutAt("plain", "stop_requested")[1].slice(0, 1));
    await painted();

    expect(focused(live.el)).toBe(one(live.el, ".tool-group-head"));
  });

  it("moves from the row's Stop to the row's head when the run drops", async () => {
    const live = await run("470px");
    one(live.el, ".tool-group-stop").focus();
    await live.end();
    await painted();

    expect(focused(live.el)).toBe(one(live.el, ".tool-group-head"));
  });

  it("leaves focus that is elsewhere where it is", async () => {
    const live = await run("470px");
    const composer = one<HTMLTextAreaElement>(live.el, "textarea");
    composer.focus();
    await live.stream(cutAt("plain", "stop_requested")[1].slice(0, 1));
    await painted();

    expect(focused(live.el)).toBe(composer);
  });

  /** The recorded question run through its call's result, the group then folded by the user. */
  async function foldedOnQuestion(): Promise<LiveRun> {
    const live = await run("470px", taskRun("question").slice(0, 14));
    one(live.el, ".tool-group-head").click();
    expect(one(live.el, ".tool-group").getAttribute("data-open")).toBe("false");
    return live;
  }

  /** The recorded question asked again under a new id, which opens the folded group. */
  async function askAgain(live: LiveRun): Promise<void> {
    const question = taskRun("question")[11] as StopEvent;
    const value = question["value"] as { task: Record<string, unknown> };
    await live.stream([
      { ...question, value: { ...value, task: { ...value.task, questionId: "q-2" } } },
    ]);
    await painted();
    expect(one(live.el, ".tool-group").getAttribute("data-open")).toBe("true");
  }

  it("moves from the row's Stop to the row's head when a question opens the row", async () => {
    const live = await foldedOnQuestion();
    one(live.el, ".tool-group-stop").focus();
    expect(focused(live.el)).toBe(one(live.el, ".tool-group-stop"));
    await askAgain(live);

    expect(focused(live.el)).toBe(one(live.el, ".tool-group-head"));
  });

  it("leaves focus that is elsewhere where it is when a question opens the row", async () => {
    const live = await foldedOnQuestion();
    const composer = one<HTMLTextAreaElement>(live.el, "textarea");
    composer.focus();
    await askAgain(live);

    expect(focused(live.el)).toBe(composer);
  });

  it("moves from the panel's Stop to the panel's row once the stop is requested", async () => {
    const live = await opened();
    await press(live, ".subagent-stop");
    await live.stream(cutAt("plain", "stop_requested")[1].slice(0, 1));
    await painted();

    expect(focused(live.el)).toBe(one(live.el, ".subagent-row"));
  });

  it("moves to the panel itself while its row has nothing to open", async () => {
    const live = await opened(beforeAnyStep());
    expect(one<HTMLButtonElement>(live.el, ".subagent-row").disabled).toBe(true);
    one(live.el, ".subagent-stop").focus();
    await live.stream(cutAt("plain", "stop_requested")[1].slice(0, 1));
    await painted();

    expect(focused(live.el)).toBe(one(live.el, ".subagent"));
  });

  it("moves from the panel's Stop to the panel's row when the run drops", async () => {
    const live = await opened();
    one(live.el, ".subagent-stop").focus();
    await live.end();
    await painted();

    expect(focused(live.el)).toBe(one(live.el, ".subagent-row"));
  });
});
