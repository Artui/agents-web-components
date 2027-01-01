import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { requestQuestion } from "../../src/ui/interrupts/question_card.js";
import recorded from "../fixtures/routines.json";

/**
 * Each radio beside its words, in the question card and in the routine form.
 * Chromium gives a radio an uneven margin, which pushes it low when centred.
 */
const LONG =
  "An answer that has to wrap over more than one line, because it says the same thing twice " +
  "and then says the same thing twice again";

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function mount(): { readonly el: AgUiChat; readonly root: ShadowRoot } {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-routines-url", "/agent/routines/");
  el.style.setProperty("--ag-ui-width", "375px");
  document.body.appendChild(el);
  return { el, root: el.shadowRoot as ShadowRoot };
}

/** The lines the words after the label's radio take. */
function lines(label: HTMLElement): readonly DOMRect[] {
  const range = document.createRange();
  range.selectNodeContents(label.lastChild as Node);
  return [...range.getClientRects()];
}

function radioOf(label: HTMLElement): DOMRect {
  return (label.querySelector("input") as HTMLElement).getBoundingClientRect();
}

/** How far the radio's centre is below the centre of the first line. */
function below(label: HTMLElement): number {
  const radio = radioOf(label);
  const line = lines(label)[0] as DOMRect;
  return radio.top + radio.height / 2 - (line.top + line.height / 2);
}

function expectLevel(labels: readonly HTMLElement[]): void {
  for (const label of labels) {
    expect(Math.abs(below(label)), label.textContent ?? "").toBeLessThan(1);
  }
}

describe("the question card's radios", () => {
  it("sit level with the first line of their words, wrapped or not", () => {
    const { root } = mount();
    const log = root.querySelector(".messages") as HTMLElement;
    void requestQuestion(log, {
      question: "Which one?",
      options: ["Friday", LONG],
      allowCustom: true,
    });
    const labels = [...root.querySelectorAll<HTMLElement>(".question-choice")];
    expect(labels).toHaveLength(3);
    expect(lines(labels[1] as HTMLElement).length).toBeGreaterThan(1);
    expectLevel(labels);
    const [first] = labels as [HTMLElement];
    expect((lines(first)[0] as DOMRect).left - radioOf(first).right).toBeCloseTo(8, 0);
  });
});

describe("the routine form's schedule", () => {
  async function schedule(): Promise<ShadowRoot> {
    vi.stubGlobal("fetch", async () => Response.json(recorded.answers.list.body));
    const { root } = mount();
    (root.querySelector(".header-btn--routines") as HTMLElement).click();
    const chat = root.querySelector(".chat") as HTMLElement;
    await expect.poll(() => chat.hasAttribute("data-panel-view")).toBe(true);
    await expect.poll(() => root.querySelector(".header-btn--new-routine")).not.toBeNull();
    (root.querySelector(".header-btn--new-routine") as HTMLElement).click();
    await expect.poll(() => root.querySelectorAll(".routine-kinds label").length).toBe(2);
    return root;
  }

  it("has its radios level with the first line of their words, wrapped or not", async () => {
    const root = await schedule();
    const labels = [...root.querySelectorAll<HTMLElement>(".routine-kinds label")];
    expectLevel(labels);
    const [first] = labels as [HTMLElement];
    expect((lines(first)[0] as DOMRect).left - radioOf(first).right).toBeCloseTo(6, 0);
    (first.lastChild as Text).data = LONG;
    expect(lines(first).length).toBeGreaterThan(1);
    expectLevel(labels);
  });

  it("keeps the words of a day in the middle of its pill", async () => {
    const root = await schedule();
    const days = [...root.querySelectorAll<HTMLElement>(".routine-day")];
    expect(days).toHaveLength(7);
    for (const day of days) {
      expect(getComputedStyle(day).alignItems).toBe("center");
      const pill = day.getBoundingClientRect();
      const words = lines(day)[0] as DOMRect;
      expect(words.top + words.height / 2).toBeCloseTo(pill.top + pill.height / 2, 0);
    }
  });
});
