/**
 * Stop on a sub-agent's folded row, laid out by a real browser: beside the head
 * and inside the row at the narrow end, gone when hidden, and drawn once.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
        // One word on one line, and a target a finger can hit.
        expect(stop.height).toBeGreaterThanOrEqual(24);
        expect(stop.height).toBeLessThan(30);
      });
    }
  }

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
