import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * What stands over the composer while files or messages wait: where its lines are, and that a
 * chip with a sentence in it keeps its buttons inside at the narrow end.
 */

const REASON = "This server refuses the file because it is not a document.";

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  document.body.removeAttribute("style");
});

/** A chat mid-run, with a message queued, a ready file, a failed one and a refused one. */
async function composing(width: number, attributes: Record<string, string> = {}) {
  const box = document.createElement("div");
  box.style.cssText = `width: ${width}px; height: 640px`;
  document.body.append(box);
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const all = { endpoint: "/agent/", placement: "embedded", "data-attachment-accept": ".pdf,.csv" };
  for (const [name, value] of Object.entries({ ...all, ...attributes })) {
    el.setAttribute(name, value);
  }
  el.uploadHandler = ({ name, type, size }) =>
    name.startsWith("bad")
      ? Promise.reject(new Error(REASON))
      : name.startsWith("slow")
        ? new Promise(() => {})
        : Promise.resolve({ id: name, name, mime: type, size });
  el.agentFactory = () =>
    makeFakeAgent({
      script: async (emit: Emit) => {
        emit.runStart();
        await new Promise(() => {});
      },
    }).agent;
  box.append(el);
  const root = el.shadowRoot as ShadowRoot;
  await expect.poll(() => root.querySelector(".attachment-tray")).not.toBeNull();
  const input = root.querySelector(".input") as HTMLTextAreaElement;
  for (const text of ["first", "and the totals"]) {
    input.value = text;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  }
  for (const name of ["report.pdf", "bad quarterly figures.csv", "photo.png", "slow.pdf"]) {
    el.attachFile(new File(["x"], name));
  }
  await expect.poll(() => root.querySelectorAll(".attachment-chip--error").length).toBe(2);
  const one = (selector: string): HTMLElement => root.querySelector(selector) as HTMLElement;
  return { el, root, one, box: (selector: string) => one(selector).getBoundingClientRect() };
}

describe("the lines over the composer", () => {
  it.each([240, 375, 900])("stand in order and inside a chat %dpx wide", async (width) => {
    const { box, root } = await composing(width);
    const chat = box(".chat");
    expect(box(".queued").bottom).toBeLessThanOrEqual(box(".attachment-tray").top);
    expect(box(".attachment-tray").bottom).toBeLessThanOrEqual(box(".attachment-note").top);
    expect(box(".attachment-note").bottom).toBeLessThanOrEqual(box(".input-row").top);
    expect(box(".attachment-note").height).toBeGreaterThan(10);
    for (const chip of root.querySelectorAll(".attachment-tray .attachment-chip, .queued > *")) {
      const { left, right } = chip.getBoundingClientRect();
      expect(left).toBeGreaterThanOrEqual(chat.left);
      expect(right).toBeLessThanOrEqual(chat.right);
    }
  });

  it.each([240, 375])("keep a failed chip's buttons and name in it at %dpx", async (width) => {
    const { root } = await composing(width);
    const chip = root.querySelector(".attachment-chip--error") as HTMLElement;
    const edge = chip.getBoundingClientRect();
    expect(chip.querySelectorAll("button")).toHaveLength(2);
    for (const child of chip.children) {
      const { left, right, top, bottom, width: wide } = child.getBoundingClientRect();
      expect(wide).toBeGreaterThan(10);
      expect(left).toBeGreaterThanOrEqual(edge.left);
      expect(right).toBeLessThanOrEqual(edge.right);
      expect(top).toBeGreaterThanOrEqual(edge.top);
      expect(bottom).toBeLessThanOrEqual(edge.bottom);
    }
    const name = chip.querySelector(".attachment-chip-name") as HTMLElement;
    expect(name.getBoundingClientRect().width).toBeGreaterThan(40);
    const said = chip.querySelector(".attachment-chip-size")?.firstChild as Text;
    for (const word of said.data.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(said, word.index);
      range.setEnd(said, word.index + word[0].length);
      expect([word[0], range.getClientRects().length]).toEqual([word[0], 1]);
    }
  });

  it("start where the composer does in the page placement", async () => {
    const { el, one, box } = await composing(900, { placement: "page" });
    el.style.setProperty("--ag-ui-content-max-width", "300px");
    const start = box(".composer").left;
    const inner = (selector: string): number =>
      box(selector).left + Number.parseFloat(getComputedStyle(one(selector)).paddingLeft);
    expect(start).toBeGreaterThan(100);
    expect(inner(".attachment-note")).toBeCloseTo(start, 0);
    expect(inner(".queued")).toBeCloseTo(start, 0);
  });

  it("are not left over the header of a collapsed embedded chat", async () => {
    const { el, one } = await composing(375);
    el.setAttribute("collapsed", "");
    for (const selector of [".queued", ".attachment-tray", ".attachment-note"]) {
      expect(getComputedStyle(one(selector)).display).toBe("none");
    }
  });

  it("takes no space for a line that has nothing to say", async () => {
    const { el, one } = await composing(375);
    el.newChat();
    expect(one(".attachment-note").hidden).toBe(true);
    expect(getComputedStyle(one(".attachment-note")).display).toBe("none");
  });
});

describe("the bar of a file being uploaded", () => {
  it.each([240, 375])("leaves its name whole at %dpx", async (width) => {
    const { root } = await composing(width);
    const chip = root.querySelector(".attachment-chip--uploading") as HTMLElement;
    const name = chip.querySelector(".attachment-chip-name") as HTMLElement;
    expect(name.textContent).toBe("slow.pdf");
    expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    expect(chip.querySelector(".attachment-chip-bar")?.getBoundingClientRect().width).toBe(48);
  });

  it("moves at the theme's pace", async () => {
    const { el, one } = await composing(375);
    el.style.setProperty("--ag-ui-motion", "0.7s");
    el.style.setProperty("--ag-ui-ease", "linear");
    const { transitionDuration, transitionTimingFunction } = getComputedStyle(
      one(".attachment-chip-bar-fill"),
    );
    expect([transitionDuration, transitionTimingFunction]).toEqual(["0.7s", "linear"]);
  });
});
