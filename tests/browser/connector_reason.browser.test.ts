import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTORS_TAG } from "../../src/constants.js";
import states from "../fixtures/connector_states.json";

/**
 * A connector that may not be used, in Chromium at the narrow end: a long reason wraps inside its
 * row and its screen, and markup in it lands as text.
 */

const HOSTILE = '<img src="x" onerror="window.__reasonPwned = 1">';
const LONG = `${states.reason} ${HOSTILE} https://billing.example/${"renewthisplan".repeat(12)}`;
const ROWS = states.answers.unavailable.body.connectors.map((one) => ({
  ...one,
  authorized: true,
  unavailableReason: LONG,
}));

function shadow(el: Element): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function expectInside(node: HTMLElement, box: HTMLElement): void {
  const rect = node.getBoundingClientRect();
  const outer = box.getBoundingClientRect();
  expect(rect.left).toBeGreaterThanOrEqual(outer.left - 1);
  expect(rect.right).toBeLessThanOrEqual(outer.right + 1);
  expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth + 1);
  // More than one line of its own text.
  expect(rect.height).toBeGreaterThan(2 * Number.parseFloat(getComputedStyle(node).fontSize));
}

async function list(): Promise<HTMLElement> {
  const el = document.createElement(CONNECTORS_TAG);
  el.setAttribute("data-connectors-url", "/c/");
  el.style.display = "block";
  el.style.width = "240px";
  document.body.append(el);
  await vi.waitFor(() => expect(shadow(el).querySelectorAll(".skill-row")).toHaveLength(2));
  return el;
}

describe("a connector's reason at 240px", () => {
  beforeAll(() => defineConnectors());

  beforeEach(() => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ connectors: ROWS })));
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it.each([
    ["the caller's own", 0],
    ["a read-only one", 1],
  ])("wraps inside the row and the screen of %s, as text", async (_, at) => {
    const el = await list();
    const row = shadow(el).querySelectorAll<HTMLElement>(".skill-row")[at] as HTMLElement;
    const inRow = row.querySelector("[part~='connector-reason']") as HTMLElement;
    expect(inRow.textContent).toBe(LONG);
    expectInside(inRow, row);
    for (const button of row.querySelectorAll("button")) {
      expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
        row.getBoundingClientRect().right + 1,
      );
    }
    row.querySelector<HTMLElement>(".skill-row-open")?.click();
    const onScreen = shadow(el).querySelector("[part~='connector-reason']") as HTMLElement;
    expect(onScreen.textContent).toBe(LONG);
    expectInside(onScreen, el);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(shadow(el).querySelector("img")).toBeNull();
    expect((window as unknown as Record<string, unknown>)["__reasonPwned"]).toBeUndefined();
  });
});
